import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const load = (file, stubs, globals = {}) => {
  const source = fs.readFileSync(path.resolve(import.meta.dirname, '..', file), 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const module = { exports: {} };
  vm.runInNewContext(compiled, { module, exports: module.exports, Error, console, Map, ...globals, require: name => stubs[name] ?? require(name) });
  return module.exports;
};
const plain = value => JSON.parse(JSON.stringify(value));
const flush = () => new Promise(resolve => setImmediate(resolve));
const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
class ApiError extends Error { constructor(status) { super(`HTTP ${status}`); this.status = status; } }
const attempt = { call_uid: 'owned-call', request_key: 'same-key', mode: 'consult', target: { extension_uid: 'colleague' } };
const session = (status, extra = {}) => ({ uid: 'transfer-one', call_uid: 'owned-call', mode: 'consult', status, target: 'Colleague', detail: status, can_complete: status === 'consulting', can_cancel: !['completed', 'recalled', 'ended', 'completing'].includes(status), ...extra });

function serviceHarness(call = { uid: 'owned-call', channel: 'phone', number: '+447700900123' }) {
  const requests = [];
  const service = load('src/services/callTransferService.ts', {
    './api': { apiRequest: async (url, options) => { requests.push({ url, options }); return url === '/voice/api/active/' ? { call } : session('ringing'); } },
    './mobileApi': { newRequestKey: () => 'same-key' },
    './config': { SERVICE_MODE: 'live' },
    '../utils/formatPhone': { formatUk: value => value.replace(/\s/g, '') },
  }).callTransferService;
  return { service, requests };
}

test('transfer resolves the owned server call and reuses its request key on retry', async () => {
  const { service, requests } = serviceHarness();
  const prepared = await service.prepare('+44 7700 900123', { extension_uid: 'colleague' }, 'consult');
  assert.deepEqual(plain(prepared), attempt);
  await service.start(prepared); await service.start(prepared);
  assert.equal(requests[0].url, '/voice/api/active/');
  assert.equal(requests[1].url, '/voice/api/transfers/');
  assert.deepEqual(plain(requests[1].options.body), { call_uid: 'owned-call', request_key: 'same-key', mode: 'consult', extension_uid: 'colleague' });
  assert.deepEqual(plain(requests[2]), plain(requests[1]));
});

test('no transfer is sent for a missing call, a different call or a non-phone call', async () => {
  for (const call of [null, { uid: 'other', channel: 'phone', number: '+447700900999' }, { uid: 'owned-call', channel: 'whatsapp', number: '+447700900123' }]) {
    const { service, requests } = serviceHarness(call);
    await assert.rejects(service.prepare('+447700900123', { number: '+447700900456' }, 'blind'));
    assert.equal(requests.length, 1);
  }
});

test('status, complete and return-to-caller use the same transfer session', async () => {
  const { service, requests } = serviceHarness();
  await service.get('transfer-one'); await service.control('transfer-one', 'complete'); await service.control('transfer-one', 'cancel');
  assert.deepEqual(requests.map(r => r.url), Array(3).fill('/voice/api/transfers/transfer-one/'));
  assert.deepEqual(plain(requests[1].options.body), { action: 'complete' });
  assert.deepEqual(plain(requests[2].options.body), { action: 'cancel' });
});

function hookHarness(service = {}) {
  const states = [], refs = [], effects = [], timers = new Map();
  let stateIndex, refIndex, effectIndex, timerId = 0;
  const react = {
    useState(initial) { const i = stateIndex++; if (!(i in states)) states[i] = initial; return [states[i], value => { states[i] = typeof value === 'function' ? value(states[i]) : value; }]; },
    useRef(initial) { const i = refIndex++; return refs[i] ??= { current: initial }; },
    useCallback(fn) { return fn; },
    useEffect(fn, deps) { const i = effectIndex++; if (!effects[i] || deps.some((value, n) => value !== effects[i].deps[n])) { effects[i]?.cleanup?.(); effects[i] = { deps, pending: fn }; } },
  };
  const requests = [];
  const ask = kind => (...args) => { const wait = deferred(); requests.push({ kind, args, ...wait }); return wait.promise; };
  const api = { prepare: ask('prepare'), start: ask('start'), get: ask('get'), control: ask('control'), ...service };
  const { useCallTransfer } = load('src/hooks/useCallTransfer.ts', {
    react, '../services/api': { ApiError }, '../services/callTransferService': { callTransferService: api, transferFinished: value => ['completed', 'recalled', 'ended'].includes(value.status) },
  }, { setTimeout(fn) { const id = ++timerId; timers.set(id, fn); return id; }, clearTimeout(id) { timers.delete(id); } });
  return { requests, timers, render() {
    stateIndex = refIndex = effectIndex = 0;
    const result = useCallTransfer('+447700900123');
    for (const effect of effects) if (effect.pending) { effect.cleanup = effect.pending(); effect.pending = null; }
    return result;
  }, tick() { const entry = timers.entries().next().value; assert.ok(entry, 'Poll scheduled'); timers.delete(entry[0]); void entry[1](); }, dispose() { effects.forEach(e => e.cleanup?.()); } };
}

async function started(h, status = 'ringing') {
  const pending = h.render().start(attempt.target, 'consult');
  h.requests[0].resolve(attempt); await flush();
  h.requests[1].resolve(session(status)); await pending;
  return h.render();
}

test('rapid taps reserve one attempt and an accepted dial is still only ringing', async () => {
  const h = hookHarness(); const actions = h.render();
  const first = actions.start(attempt.target, 'consult'); void actions.start(attempt.target, 'consult');
  assert.equal(h.requests.length, 1);
  h.requests[0].resolve(attempt); await flush(); assert.equal(h.requests.length, 2);
  h.requests[1].resolve(session('ringing')); await first;
  assert.equal(h.render().session.status, 'ringing'); assert.equal(h.timers.size, 1); h.dispose();
});

test('an uncertain start is checked with the same attempt, never a new destination', async () => {
  const h = hookHarness(); const first = h.render().start(attempt.target, 'consult');
  h.requests[0].resolve(attempt); await flush(); h.requests[1].reject(new Error('Dropped response')); await first;
  assert.equal(h.render().needsRecovery, true);
  const retry = h.render().recover(); assert.equal(h.requests.length, 3);
  assert.equal(h.requests[2].kind, 'start'); assert.equal(h.requests[2].args[0], h.requests[1].args[0]);
  h.requests[2].resolve(session('ringing')); await retry;
  assert.equal(h.render().needsRecovery, false); h.dispose();
});

test('speak-first completion waits for server confirmation and then stops polling', async () => {
  const h = hookHarness(); await started(h);
  h.tick(); h.requests[2].resolve(session('consulting')); await flush();
  assert.equal(h.render().session.can_complete, true);
  const completing = h.render().control('complete'); h.requests[3].resolve(session('completing')); await completing;
  assert.equal(h.render().session.status, 'completing');
  h.tick(); h.requests[4].resolve(session('completed')); await flush();
  assert.equal(h.render().session.status, 'completed'); assert.equal(h.timers.size, 0); h.dispose();
});

test('late polling cannot overwrite a successful return to caller', async () => {
  const h = hookHarness(); await started(h);
  h.tick(); const oldPoll = h.requests[2];
  const cancel = h.render().control('cancel'); h.requests[3].resolve(session('recalled')); await cancel; h.render();
  oldPoll.resolve(session('ringing')); await flush();
  assert.equal(h.render().session.status, 'recalled'); assert.equal(h.timers.size, 0);
  h.render().reset(); assert.equal(h.render().session, null); h.dispose();
});

test('leaving the call while preparing prevents a late transfer request', async () => {
  const h = hookHarness(); const pending = h.render().start(attempt.target, 'blind'); h.dispose();
  h.requests[0].resolve(attempt); await pending;
  assert.equal(h.requests.length, 1); assert.equal(h.timers.size, 0);
});

test('a validation failure allows a new deliberate attempt', async () => {
  const h = hookHarness(); const pending = h.render().start(attempt.target, 'blind');
  h.requests[0].resolve(attempt); await flush(); h.requests[1].reject(new ApiError(400)); await pending;
  assert.equal(h.render().needsRecovery, false);
  void h.render().start({ number: '+447700900456' }, 'blind');
  assert.equal(h.requests[2].kind, 'prepare'); h.dispose();
});

const React = require('react');
const components = new Proxy({}, { get: (_target, name) => String(name) });
const theme = { colors: new Proxy({}, { get: () => '#000' }), spacing: { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 24 }, fontFamily: { bold: 'bold' }, layout: { callAvatar: 80, dialBtn: 64 }, radius: { md: 12, xxl: 24 }, ACCENT: { mint: '#0f0', aiBlue: '#00f' } };
const native = { View: 'View', TextInput: 'TextInput', ScrollView: 'ScrollView', Pressable: 'Pressable', KeyboardAvoidingView: 'KeyboardAvoidingView', Modal: 'Modal', Platform: { OS: 'ios' }, StyleSheet: { create: value => value } };
function nodes(tree, parents = []) {
  if (!tree || typeof tree !== 'object') return [];
  if (Array.isArray(tree)) return tree.flatMap(child => nodes(child, parents));
  return [{ tree, parents }, ...nodes(tree.props?.children, [...parents, tree])];
}
const find = (tree, predicate) => nodes(tree).find(({ tree }) => predicate(tree));
function stateHooks() {
  const states = [], refs = []; let index = 0, ref = 0;
  return { begin() { index = ref = 0; }, hooks: { ...React,
    useState(initial) { const i = index++; if (!(i in states)) states[i] = initial; return [states[i], value => { states[i] = value; }]; },
    useRef(initial) { const i = ref++; return refs[i] ??= { current: initial }; },
    useEffect(fn) { fn(); },
  } };
}

test('the prominent transfer action opens the sheet from the fixed connected-call controls', () => {
  const hooks = stateHooks(); hooks.hooks.useEffect = () => {};
  const state = { activeCall: { phoneNumber: '+447700900123', displayName: 'Caller', displaySubtitle: 'Business call', startedAt: 1, isRecording: true }, isLiveCall: true, callPhase: 'active' };
  let mayBeRecording = true;
  const store = selector => selector ? selector(state) : state; store.getState = () => state;
  const screen = load('src/app/active-call.tsx', {
    react: hooks.hooks, 'react-native': native, 'expo-router': { useRouter: () => ({}) }, 'lucide-react-native': components,
    'react-native-reanimated': { default: { View: 'Animated.View' }, FadeIn: { duration() {} } },
    'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) },
    '../store/callStore': { useCallStore: store }, '../hooks/useContacts': { useContact() {} },
    '../hooks/usePhoneSettings': { useMayBeRecording: () => mayBeRecording },
    '../services/voipService': { isExpoGo: false }, '../theme': theme,
    '../utils/formatPhone': { formatUk: value => value }, '../utils/formatTime': { formatDuration: () => '00:01' },
    ...Object.fromEntries(['CallControlButton', 'CallInsights', 'ConnectedRing', 'PoorConnectionBanner', 'DialPad', 'TransferSheet'].map(name => [`../components/calls/${name}`, { [name]: name }])),
    ...Object.fromEntries(['AppButton', 'AppText', 'Avatar'].map(name => [`../components/ui/${name}`, { [name]: name }])),
    '../components/ui/motion': { popIn() {}, rise() {}, PressableScale: 'PressableScale', PulsingDot: 'PulsingDot' },
  }).default;
  const render = () => { hooks.begin(); return screen(); };
  let tree = render(); const action = find(tree, node => node.props?.label === 'Transfer');
  assert.ok(action); assert.equal(action.tree.props.disabled, false);
  assert.equal(action.parents.some(parent => parent.type === 'ScrollView'), false, 'Transfer stays outside scrolling caller details');
  action.tree.props.onPress(); tree = render();
  assert.equal(find(tree, node => node.type === 'TransferSheet').tree.props.visible, true);
  assert.ok(find(tree, node => node.type === 'AppText' && node.props.children === 'Recording'), 'Recording shows while the call may be recorded');
  mayBeRecording = false; tree = render();
  assert.equal(Boolean(find(tree, node => node.type === 'AppText' && node.props.children === 'Recording')), false, 'No Recording badge with Record Calls off');
  state.callPhase = 'ringing'; tree = render();
  assert.equal(find(tree, node => node.props?.label === 'Transfer').tree.props.disabled, true);
});

function sheetHarness() {
  const hooks = stateHooks(); const calls = []; let completed = 0;
  const transfer = { session: null, busy: false, needsRecovery: false, error: '', start: (...args) => calls.push(args), reset() {}, control() {}, recover() {} };
  const Sheet = load('src/components/calls/TransferSheet.tsx', {
    react: hooks.hooks, 'react-native': native,
    '@tanstack/react-query': { useQuery: () => ({ isPending: false, isError: false, data: [{ uid: 'colleague', name: 'Alex', extension: '102', user_id: 8 }, { uid: 'me', name: 'Myself', extension: '101', user_id: 7 }] }) },
    'react-native-safe-area-context': { useSafeAreaInsets: () => ({ bottom: 0 }) },
    '../../hooks/useCallTransfer': { useCallTransfer: () => transfer }, '../../hooks/useMyUserId': { useMyUserId: () => 7 }, '../../services/callService': { callService: {} },
    '../../theme': theme, '../../utils/formatPhone': { formatUk: value => value, transferNumber: value => value.replace(/[ ()-]/g, '') },
    '../ui/AppButton': { AppButton: 'AppButton' }, '../ui/AppText': { AppText: 'AppText' }, '../ui/Avatar': { Avatar: 'Avatar' }, '../ui/motion': { PressableScale: 'PressableScale' },
  }).TransferSheet;
  return { transfer, calls, completed: () => completed, render() { hooks.begin(); return Sheet({ visible: true, phoneNumber: '+447700900123', connected: true, onClose() {}, onTransferred() { completed++; } }); } };
}

test('staff are one tap away: transfer straight over or speak first', () => {
  const h = sheetHarness(); const tree = h.render();
  find(tree, node => node.props?.accessibilityLabel === 'Transfer to Alex').tree.props.onPress();
  find(tree, node => node.props?.accessibilityLabel === 'Speak to Alex first').tree.props.onPress();
  assert.deepEqual(plain(h.calls), [[{ extension_uid: 'colleague' }, 'blind'], [{ extension_uid: 'colleague' }, 'consult']]);
});

test('outside numbers are validated and UK numbers are sent in international form', () => {
  const h = sheetHarness(); let tree = h.render();
  const type = value => { find(tree, node => node.props?.accessibilityLabel === 'Outside transfer number').tree.props.onChangeText(value); tree = h.render(); };
  const press = () => { find(tree, node => node.props?.accessibilityLabel === 'Transfer to outside number').tree.props.onPress(); tree = h.render(); };
  type('abc'); press(); assert.equal(h.calls.length, 0);
  type('07700 900456'); press();
  assert.deepEqual(plain(h.calls[0]), [{ number: '+447700900456' }, 'blind']);
});

test('completion is shown only during consultation and success is announced only once confirmed', () => {
  const h = sheetHarness(); h.transfer.session = session('ringing');
  assert.equal(find(h.render(), node => node.props?.label === 'Complete Transfer'), undefined);
  assert.equal(h.completed(), 0); h.transfer.session = session('consulting');
  assert.ok(find(h.render(), node => node.props?.label === 'Complete Transfer'));
  assert.ok(find(h.render(), node => node.props?.label === 'Return To Caller'));
  assert.equal(h.completed(), 0); h.transfer.session = session('completed'); h.render(); h.render();
  assert.equal(h.completed(), 1);
});

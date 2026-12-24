/* global __dirname */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

function harness() {
  const listeners = new Map(), calls = [];
  let pending = null;
  const native = {
    configureSession: (...args) => calls.push(['session', ...args]), clearSession: () => calls.push(['clear']),
    getPendingInvitation: () => pending, getPushToken: async () => 'apple-voip-token', getApnsEnvironment: () => 'sandbox',
    updateCall: (...args) => calls.push(['update', ...args]), answerCall: uid => calls.push(['answer', uid]),
    callConnected: uid => calls.push(['connected', uid]), endCall: (...args) => calls.push(['end', ...args]),
    addListener: (name, fn) => { listeners.set(name, fn); return { remove: () => listeners.delete(name) }; },
  };
  const source = fs.readFileSync(path.join(__dirname, '../modules/callpilot-keepalive/src/index.ts'), 'utf8');
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  const module = { exports: {} };
  vm.runInNewContext(code, { module, exports: module.exports, require: name => {
    if (name === 'react-native') return { Platform: { OS: 'ios' } };
    if (name === 'expo-modules-core') return { requireNativeModule: () => native };
    throw new Error(name);
  } });
  return { ...module.exports, calls, listeners, setPending: value => { pending = value; } };
}
const invitation = { call_uuid: '11111111-1111-4111-8111-111111111111', organization_uid: '22222222-2222-4222-8222-222222222222', expires_at: '2026-12-16T12:00:45Z', action: 'open' };

test('iPhone native push registers the signed build environment and controls CallKit', async () => {
  const h = harness();
  assert.equal(h.nativeCallPush.available, true);
  h.nativeCallPush.configureSession('device', 'business');
  assert.equal(await h.iosCallPush.token(), 'apple-voip-token');
  assert.equal(h.iosCallPush.environment(), 'sandbox');
  h.iosCallPush.answer(invitation.call_uuid); h.nativeCallPush.markCallActive(invitation.call_uuid);
  h.nativeCallPush.endCall(invitation.call_uuid);
  assert.deepEqual(h.calls.map(row => row[0]), ['session', 'answer', 'connected', 'end']);
});

test('native CallKit Answer and End are correlated to the exact pending invitation', () => {
  const h = harness(), received = [];
  const subscription = h.nativeCallPush.addInviteListener(value => received.push(value));
  h.setPending(invitation);
  h.listeners.get('onCallPush')({ push: JSON.stringify(invitation) });
  h.listeners.get('onCallAction')({ action: 'answer', call_uuid: invitation.call_uuid });
  h.listeners.get('onCallAction')({ action: 'end', call_uuid: invitation.call_uuid });
  h.listeners.get('onCallAction')({ action: 'answer', call_uuid: 'other-call' });
  assert.deepEqual(received.map(value => value.action), ['open', 'answer', 'decline']);
  subscription.remove(); assert.equal(h.listeners.size, 0);
});

test('iPhone cancellation is independent of React screens and active media markers', () => {
  const h = harness(), cancelled = [];
  h.nativeCallPush.addCancelListener(uid => cancelled.push(uid));
  h.listeners.get('onCallCancelled')({ call_uuid: invitation.call_uuid });
  assert.deepEqual(cancelled, [invitation.call_uuid]);
  h.nativeCallPush.clearSession(); assert.equal(h.calls.at(-1)[0], 'clear');
});

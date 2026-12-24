import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const compiled = ts.transpileModule(fs.readFileSync(path.resolve(import.meta.dirname, '../src/store/callStore.ts'), 'utf8'),
  { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;

/** Plays a call through the store and returns the state after it ends. */
function play(phases, message) {
  let listener;
  const idle = new Proxy({}, { get: () => () => undefined });
  const stubs = {
    zustand: require('zustand'),
    'react-native': { Alert: { alert() {} }, AppState: { currentState: 'active' }, Platform: { OS: 'ios' } },
    '../services/voipService': { usesWebVoipEngine: false, voipSupported: true, prefetchCallIdentity: async () => ({}), nativeVoipService: new Proxy({}, { get: (_t, key) => (value) => { if (value?.onCallPhase) listener = value; return Promise.resolve(); } }) },
    '../services/notificationService': { notificationService: { getRemotePushStatus: () => ({ ready: false }), registerRemotePush: async () => ({ ready: false }), setStatusListener() {}, stopRemotePush() {} } },
    '../services/mobileCallService': { mobileCallService: idle }, '../services/feedback': { feedback: idle }, '../services/keepAlive': { keepAlive: idle },
  };
  const module = { exports: {} };
  vm.runInNewContext(compiled, { module, exports: module.exports, console, setTimeout: () => 0, Date, JSON, Promise,
    require: (name) => stubs[name] ?? new Proxy({}, { get: () => idle }) });
  const store = module.exports.useCallStore;
  store.getState().initVoip();
  assert.ok(listener, 'the store listens to the phone');
  store.setState({ isLiveCall: true, activeCall: { phoneNumber: '+447700900123', displayName: 'Test', startedAt: Date.now() - 4000 } });
  for (const phase of phases) listener.onCallPhase(phase);
  if (message) listener.onCallFailed(message);
  return store.getState();
}

test('a call that never connected has no talk time, and one that did has some', () => {
  assert.equal(play(['connecting', 'ended'], 'The call could not be connected.').calls[0].durationSeconds, 0);
  assert.ok(play(['ringing', 'active', 'ended']).calls[0].durationSeconds >= 1);
});
test('no page opens after a call', () => {
  const src = (file) => path.resolve(import.meta.dirname, '../src/app', file);
  assert.equal(fs.existsSync(src('call-outcome.tsx')), false);
  assert.doesNotMatch(fs.readFileSync(src('active-call.tsx'), 'utf8'), /call-outcome/);
});

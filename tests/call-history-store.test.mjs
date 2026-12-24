import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import * as callPaging from '../src/utils/callPaging.ts';

const require = createRequire(import.meta.url);
const compiled = ts.transpileModule(
  fs.readFileSync(path.resolve(import.meta.dirname, '../src/store/callStore.ts'), 'utf8'),
  { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } },
).outputText;

const call = (n) => ({ id: `c${n}`, phoneNumber: '1', timestamp: new Date(Date.UTC(2026, 0, 1) + n * 60000).toISOString() });
const range = (from, to) => Array.from({ length: from - to + 1 }, (_, i) => call(from - i));
const flush = () => new Promise((resolve) => setImmediate(resolve));

function harness({ cached = null } = {}) {
  const requests = [];
  const log = { written: [], cleared: 0 };
  const defer = (kind, offset) => new Promise((resolve, reject) => requests.push({ kind, offset, resolve, reject }));
  const stubs = {
    zustand: require('zustand'),
    'react-native': { Alert: {}, AppState: {}, Platform: { OS: 'ios' } },
    '../services/callService': { callService: { getCalls: (o = 0) => defer('calls', o), getVoicemails: () => defer('voicemails'),
      deleteCalls: (id, scope) => defer('delete', `${id}:${scope}`) } },
    '../services/callHistoryCache': { callHistoryCache: {
      read: async () => cached, write: async (calls) => { log.written.push(calls); }, clear: async () => { log.cleared += 1; } } },
    '../services/voipService': { usesWebVoipEngine: false, nativeVoipService: {}, voipSupported: true },
    '../utils/callPaging': callPaging,
  };
  const module = { exports: {} };
  vm.runInNewContext(compiled, {
    module, exports: module.exports, console: { warn() {} }, setTimeout, Date, JSON, Promise,
    require: (name) => stubs[name] ?? {},
  });
  const pending = (kind) => requests.filter((r) => r.kind === kind);
  return { store: module.exports.useCallStore, pending, log };
}
const ids = (store) => [...store.getState().calls].map((c) => c.id);

test('saved calls show at once, while the server is still answering', async () => {
  const { store, pending } = harness({ cached: { calls: range(50, 1), contacts: {} } });
  const loading = store.getState().load();
  await flush();
  assert.equal(store.getState().status, 'ready');
  assert.equal(store.getState().calls.length, 50);
  pending('calls')[0].resolve({ calls: range(52, 3), contacts: {}, next: 50 });
  pending('voicemails')[0].resolve([]);
  await loading;
  assert.equal(ids(store)[0], 'c52');
  assert.equal(store.getState().nextCallsOffset, 50);
});

test('first use needs one page only and never waits for voicemails', async () => {
  const { store, pending } = harness();
  void store.getState().load();
  void store.getState().load();
  await flush();
  assert.equal(pending('calls').length, 1);
  pending('calls')[0].resolve({ calls: range(100, 51), contacts: {}, next: 50 });
  await flush();
  assert.equal(store.getState().status, 'ready');
  assert.equal(store.getState().calls.length, 50);
});

test('older calls load one page at a time and survive a refresh', async () => {
  const { store, pending } = harness();
  const first = store.getState().load();
  await flush();
  pending('calls')[0].resolve({ calls: range(100, 51), contacts: {}, next: 50 });
  pending('voicemails')[0].resolve([]);
  await first;
  void store.getState().loadMoreCalls();
  void store.getState().loadMoreCalls();
  assert.deepEqual(pending('calls').map((r) => r.offset), [0, 50]);
  pending('calls')[1].resolve({ calls: range(50, 1), contacts: {}, next: null });
  await flush();
  assert.equal(store.getState().calls.length, 100);
  void store.getState().load();
  await flush();
  pending('calls')[2].resolve({ calls: range(101, 52), contacts: {}, next: 50 });
  await flush();
  assert.equal(store.getState().calls.length, 101);
  assert.equal(store.getState().nextCallsOffset, null);
});

test('a failed refresh keeps saved calls; with nothing saved it reports an error', async () => {
  const saved = harness({ cached: { calls: range(5, 1), contacts: {} } });
  void saved.store.getState().load();
  await flush();
  saved.pending('calls')[0].reject(new Error('timeout'));
  await flush();
  assert.equal(saved.store.getState().status, 'ready');
  assert.equal(saved.store.getState().calls.length, 5);

  const empty = harness();
  void empty.store.getState().load();
  await flush();
  empty.pending('calls')[0].reject(new Error('timeout'));
  await flush();
  assert.equal(empty.store.getState().status, 'error');
});

test('a response that arrives after sign-out is ignored', async () => {
  const { store, pending, log } = harness();
  void store.getState().load();
  await flush();
  store.getState().resetHistory();
  pending('calls')[0].resolve({ calls: range(5, 1), contacts: {}, next: null });
  await flush();
  assert.equal(store.getState().calls.length, 0);
  assert.equal(log.written.length, 0);
  assert.equal(log.cleared, 1);
});

test('deleted calls leave the list, the saved copy and the paging position', async () => {
  const { store, pending, log } = harness();
  const loading = store.getState().load();
  await flush();
  pending('calls')[0].resolve({ calls: range(50, 1), contacts: {}, next: 50 });
  pending('voicemails')[0].resolve([]);
  await loading;
  const deleting = store.getState().deleteCalls('c9', 'number');
  pending('delete')[0].resolve(['c9', 'c4']);
  await deleting;
  assert.equal(pending('delete')[0].offset, 'c9:number');
  assert.ok(!ids(store).includes('c9') && !ids(store).includes('c4'));
  assert.equal(store.getState().nextCallsOffset, 48);
  assert.equal(log.written.at(-1).length, 48);
});

test('a refused delete keeps the call', async () => {
  const { store, pending } = harness();
  store.setState({ calls: range(3, 1), status: 'ready' });
  const deleting = store.getState().deleteCalls('c2', 'call');
  pending('delete')[0].reject(new Error('Only an owner or administrator can delete calls.'));
  await assert.rejects(deleting, /owner/);
  assert.equal(ids(store).length, 3);
});

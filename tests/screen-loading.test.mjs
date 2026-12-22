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
  const compiled = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  const module = { exports: {} };
  vm.runInNewContext(compiled, {
    module, exports: module.exports, console, setTimeout, clearTimeout, Date, JSON, Promise, URLSearchParams, Error,
    ...globals,
    require: (name) => stubs[name] ?? {},
  });
  return module.exports;
};

class ApiError extends Error {
  constructor(status) { super(`status ${status}`); this.status = status; }
}

function contactService(pages) {
  const asked = [];
  const exports = load('src/services/contactService.ts', {
    './api': { ApiError, apiRequest: async () => [], jigsaw: async () => ({ results: [] }) },
    './config': { SERVICE_MODE: 'live', mockDelay: async () => undefined },
    './mobileApi': { mobileApi: { contacts: async ({ offset }) => {
      asked.push(offset);
      const page = pages[asked.length - 1];
      if (page instanceof Error) throw page;
      return page;
    } } },
    './mappers': { mapContact: (c) => ({ id: c.id, name: c.id }) },
  });
  return { service: exports.contactService, asked };
}
const people = (from, n) => Array.from({ length: n }, (_, i) => ({ id: `p${from + i}` }));

test('contacts fetch one batch and request the next batch only on demand', async () => {
  const { service, asked } = contactService([
    { results: people(0, 50), next: 50, count: 101 },
    { results: people(50, 50), next: 100, count: 101 },
    new ApiError(502),
    { results: people(100, 1), next: null, count: 101 },
  ]);
  const first = await service.getContactPage();
  assert.equal(first.list.length, 50);
  assert.equal(first.next, 50);
  assert.deepEqual(asked, [0]);
  const second = await service.getContactPage('', first.next);
  assert.equal(second.list.length, 50);
  assert.deepEqual(asked, [0, 50]);
  await assert.rejects(service.getContactPage('', second.next), /502/);
  assert.equal(first.list.length + second.list.length, 100);
  const last = await service.getContactPage('', second.next);
  assert.equal(last.list.length, 1);
  assert.equal(last.next, null);
  assert.deepEqual(asked, [0, 50, 100, 100]);
});

test('a failed first contacts page is still an error', async () => {
  const { service } = contactService([new ApiError(500)]);
  await assert.rejects(service.getContacts(), /500/);
});

function messageStore({ cached, inbox }) {
  const written = [];
  const exports = load('src/store/messageStore.ts', {
    zustand: require('zustand'),
    '../services/messageService': { messageService: { getInbox: inbox } },
    '../services/accountCache': { accountCache: {
      read: async () => cached, write: async (_name, value) => { written.push(value); } } },
    '../services/mappers': { buildConversations: () => [], conversationId: () => '', messagePreview: () => '' },
  });
  return { store: exports.useMessageStore, written };
}
const thread = (id, minute) => ({ id, contactId: id, channel: 'sms', unreadCount: 0, lastMessagePreview: '', serverThread: true,
  lastMessageAt: new Date(Date.UTC(2026, 0, 1, 0, minute)).toISOString() });

test('saved conversations show at once and stay when the refresh fails', async () => {
  let fail;
  const { store } = messageStore({
    cached: { conversations: [thread('a', 1)], messages: {}, conversationContacts: {} },
    inbox: () => new Promise((_resolve, reject) => { fail = reject; }),
  });
  const loading = store.getState().load();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(store.getState().status, 'ready');
  assert.equal(store.getState().conversations.length, 1);
  fail(new Error('timeout'));
  await loading;
  assert.equal(store.getState().status, 'ready');
  assert.equal(store.getState().conversations[0].id, 'a');
});

test('a fresh inbox replaces the saved one and is saved for next time', async () => {
  const { store, written } = messageStore({
    cached: null,
    inbox: async () => ({ threads: [thread('b', 2), thread('c', 3)], messages: [], contacts: {} }),
  });
  await store.getState().load();
  assert.deepEqual(store.getState().conversations.map((c) => c.id), ['b', 'c']);
  assert.deepEqual(Array.from(written.at(-1).conversations, (c) => c.id), ['c', 'b']);
});

function api(responses) {
  const calls = [];
  const fetch = async (url, options) => {
    calls.push(options.method);
    const next = responses.shift();
    if (next instanceof Error) throw next;
    return { status: next, ok: next < 400, headers: { get: () => null }, text: async () => (next < 400 ? '{"ok":true}' : '') };
  };
  const exports = load('src/services/api.ts', {
    '@react-native-async-storage/async-storage': { default: {} },
    'expo-secure-store': {},
    'react-native': { Platform: { OS: 'ios' } },
  }, { fetch, AbortController, process: { env: {} }, Number });
  return { apiRequest: exports.apiRequest, calls };
}

test('reads retry a dropped connection and a server error', async () => {
  const { apiRequest, calls } = api([new TypeError('Network request failed'), 503, 200]);
  assert.deepEqual(await apiRequest('/x/', { auth: false }), { ok: true });
  assert.equal(calls.length, 3);
});

test('writes are never retried', async () => {
  const { apiRequest, calls } = api([503, 200]);
  await assert.rejects(apiRequest('/x/', { method: 'POST', body: {}, auth: false }), /503/);
  assert.equal(calls.length, 1);
});

test('legacy call history fallback honours continuation without downloading a second missed list', async () => {
  const asked = [];
  const calls = load('src/services/callService.ts', {
    './api': { ApiError, apiRequest: async (url) => { asked.push(url); return { calls: [{ uid: 'a', status: 'missed' }], next: 50 }; } },
    './config': { SERVICE_MODE: 'live' },
    './mobileApi': { mobileApi: { calls: async () => { throw new ApiError(404); } } },
    '../utils/callKind': { isAiScreeningCall: () => false },
    '../utils/callPaging': { nextOffset: (value) => value },
    './mappers': { mapCall: row => ({ id: row.uid, timestamp: '2026-01-01' }) },
  }).callService;
  assert.equal((await calls.getCalls()).next, 50);
  assert.equal((await calls.getCalls(50)).calls.length, 1);
  assert.deepEqual(asked, ['/voice/api/calls/?offset=0&limit=50', '/voice/api/calls/?offset=50&limit=50']);
});

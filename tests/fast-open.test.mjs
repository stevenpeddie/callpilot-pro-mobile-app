import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const { QueryClient } = require('@tanstack/react-query');
const load = (file, stubs, globals = {}) => {
  const source = fs.readFileSync(path.resolve(import.meta.dirname, '..', file), 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  }).outputText;
  const module = { exports: {} };
  vm.runInNewContext(compiled, { module, exports: module.exports, console, setTimeout, clearTimeout, JSON, Promise, Map, ...globals, require: (n) => stubs[n] ?? {} });
  return module.exports;
};
const person = (id) => ({ id, name: id, phone: '+447700900123' });

function setup(saved = null) {
  const asked = [], written = [], effects = [];
  let client;
  const hooks = load('src/hooks/useContacts.ts', {
    '@tanstack/react-query': { ...require('@tanstack/react-query'), useQueryClient: () => client, useInfiniteQuery: () => ({ data: undefined }) },
    react: { useEffect: (fn) => effects.push(fn), useMemo: (fn) => fn() },
    '../services/accountCache': { accountCache: { read: async () => saved, write: async (...a) => { written.push(a); } } },
    '../services/contactService': { contactService: { getContactPage: async (q, offset, kind) => { asked.push([q, offset, kind]); return { list: [person(`${kind}-${offset}`)], next: 50, count: 9000 }; } } },
  });
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return { hooks, client, asked, written, effects };
}

test('opening shows the list saved on the phone before the server answers', async () => {
  const { hooks, client, effects } = setup({ list: [person('saved')], next: 50, count: 9000 });
  hooks.useContacts();
  effects.forEach((run) => run());
  await new Promise((r) => setTimeout(r, 5));
  const key = hooks.contactsQuery('', 'all').queryKey;
  assert.equal(client.getQueryData(key).pages[0].list[0].id, 'saved');
  assert.equal(client.getQueryState(key).dataUpdatedAt, 0, 'marked old, so the fresh page still loads');
});

test('opening asks the server for one page only and saves it, never the whole database', async () => {
  const { hooks, client, asked, written } = setup();
  await client.fetchInfiniteQuery(hooks.contactsQuery('', 'all'));
  assert.deepEqual(asked, [['', 0, 'all']]);
  assert.deepEqual(written.map(([name]) => name), ['contacts-all']);
  await client.fetchInfiniteQuery(hooks.contactsQuery('smith', 'all'));
  assert.equal(written.length, 1, 'searches are not saved');
});

test('refresh goes back to one page after a long scroll', () => {
  const { hooks, client } = setup();
  const key = hooks.contactsQuery('', 'all').queryKey;
  client.setQueryData(key, { pages: [1, 2, 3].map((n) => ({ list: [person(`p${n}`)], next: n * 50, count: 9000 })), pageParams: [0, 50, 100] });
  hooks.keepFirstPage(client, '', 'all');
  assert.equal(client.getQueryData(key).pages.length, 1);
  assert.equal(hooks.findLoadedContact(client, 'p1').name, 'p1');
  assert.equal(hooks.findLoadedContact(client, 'p9'), undefined);
});

test('a typed number is searched the same way however it is written', () => {
  const { hooks } = setup();
  for (const n of ['07700 900123', '+44 7700 900123', '00447700900123']) assert.equal(hooks.searchDigits(n), '7700900123');
});

test('a keypad digit goes in on touch, once, and still works for a screen reader', () => {
  const sent = [];
  const jsx = (type, props) => ({ type, props });
  const { DialPadKey } = load('src/components/calls/DialPadKey.tsx', {
    react: { useState: (v) => [v, () => {}], useRef: (v) => ({ current: v }) },
    'react/jsx-runtime': { jsx, jsxs: jsx },
    'react-native': { StyleSheet: { create: (s) => s } },
    '../../services/feedback': { feedback: { key() {} } },
    '../../theme': { colors: {}, fontFamily: {} },
  });
  const key = DialPadKey({ digit: '7', onPress: (d) => sent.push(d) }).props;
  key.onPressIn();
  assert.deepEqual(sent, ['7']);
  key.onPress();
  assert.deepEqual(sent, ['7']);
  key.onPress();
  assert.deepEqual(sent, ['7', '7']);
  const zero = DialPadKey({ digit: '0', onPress: (d) => sent.push(d), onLongPress: () => sent.push('+') }).props;
  zero.onPressIn(); zero.onLongPress();
  assert.deepEqual(sent, ['7', '7', '+']);
});

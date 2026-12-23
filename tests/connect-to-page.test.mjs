import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const file = path.resolve(import.meta.dirname, '../src/app/(tabs)/messages.tsx');
const js = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;

/** Every component is its own name, so the tree can be searched by name. */
const names = new Proxy({}, { get: (_, name) => name });
function screen(query, tab) {
  let state = 0;
  const stubs = {
    'react/jsx-runtime': require('react/jsx-runtime'),
    react: { useState: (initial) => [state++ === 0 ? tab : typeof initial === 'function' ? initial() : initial, (next) => { screen.next = next; }], useMemo: (fn) => fn(), useEffect: () => {} },
    '@tanstack/react-query': { useQuery: () => query },
    'expo-router': { useRouter: () => ({}) },
    'react-native': { StyleSheet: { create: (styles) => styles }, View: 'View' },
    'react-native-reanimated': { default: { FlatList: 'FlatList', View: 'View' }, __esModule: true },
    '../../hooks/useContacts': { useContacts: () => ({ data: [] }) },
    '../../services/mappers': { mergeConversationsByContact: (list) => list },
    '../../store/messageStore': { useMessageStore: () => ({ status: 'ready', conversations: [], conversationContacts: {}, load() {} }) },
    '../../theme': { ACCENT: {}, CHANNEL_COLOUR: {}, CHANNEL_LABEL: { sms: 'SMS' }, colors: {}, fontFamily: {}, spacing: {} },
  };
  const module = { exports: {} };
  vm.runInNewContext(js, { module, exports: module.exports, Map, Date, console, require: (name) => stubs[name] ?? names });
  const found = {};
  (function walk(node) {
    if (Array.isArray(node)) return node.forEach(walk);
    if (!node?.props) return;
    found[node.type] = node.props;
    walk(node.props.children);
  })(module.exports.default());
  return found;
}

const none = { data: [], isFetching: false, isError: false };
const failed = { data: undefined, isFetching: false, isError: true };
const loading = { data: undefined, isFetching: true, isError: false };
const some = { data: [{ key: 'teams', state: 'available' }], isFetching: false, isError: false };

test('the Connect To button and Other tab show whatever the server answers', () => {
  for (const query of [none, failed, loading, some]) {
    const found = screen(query, 'all');
    assert.ok(found.SegmentedTabs.tabs.some(({ key }) => key === 'other'));
    screen.next = undefined;
    found.PressableScale.onPress();
    assert.equal(screen.next, 'other');
  }
});

test('the Connect To page always says something', () => {
  assert.equal(screen(none, 'other').EmptyState.title, 'No connections available');
  assert.match(screen(failed, 'other').ErrorState.description, /connections/);
  assert.match(screen(loading, 'other').LoadingState.label, /connections/);
  assert.equal(screen(some, 'other').ConnectionGrid.connections.length, 1);
});

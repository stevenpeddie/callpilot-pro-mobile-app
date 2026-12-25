import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

const load = (apiRequest) => {
  const file = path.resolve(import.meta.dirname, '../src/services/businessNumbersService.ts');
  const js = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;
  const module = { exports: {} };
  vm.runInNewContext(js, { module, exports: module.exports, require: (n) => n === './api' ? { apiRequest } : { SERVICE_MODE: 'live', mockDelay: async () => undefined } });
  return module.exports.businessNumbersService;
};
const plain = (v) => JSON.parse(JSON.stringify(v));
const row = { uid: 'a', number: '+441632960100', label: 'Main line', is_main: true };

test('numbers show to the owner only', async () => {
  assert.deepEqual(plain(await load(async () => ({ can_manage: true, can_delete: true, results: [row] })).list()), [{ uid: 'a', number: '+441632960100', label: 'Main line', isMain: true }]);
  assert.equal(await load(async () => ({ can_manage: true, can_delete: false, results: [row] })).list(), null);
  // An older server does not say, so nothing is shown.
  assert.equal(await load(async () => ({ can_manage: true, results: [row] })).list(), null);
});

test('a delete names the number it confirms', async () => {
  const calls = [];
  await load(async (url, options) => { calls.push([url, options]); return {}; }).remove({ uid: 'a', number: '+441632960100', label: '', isMain: true });
  assert.deepEqual(plain(calls), [['/voice/api/recording-settings/', { method: 'DELETE', body: { uid: 'a', confirm: '+441632960100' } }]]);
});

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

class ApiError extends Error { constructor(status) { super(''); this.status = status; } }
const load = (apiRequest) => {
  const file = path.resolve(import.meta.dirname, '../src/services/phoneSettingsService.ts');
  const js = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  const module = { exports: {} };
  vm.runInNewContext(js, { module, exports: module.exports, Error, Object, require: (n) => n === './api' ? { ApiError, apiRequest } : { SERVICE_MODE: 'live', mockDelay: async () => undefined } });
  return module.exports.phoneSettingsService;
};
const plain = (v) => JSON.parse(JSON.stringify(v));

test('only switches the server really has are shown', async () => {
  assert.deepEqual(plain(await load(async () => ({ record_calls: true, sms_fallback: 'yes', other: true })).get()), { record_calls: true });
  assert.deepEqual(plain(await load(async () => { throw new ApiError(404); }).get()), {});
  await assert.rejects(load(async () => { throw new ApiError(500); }).get());
});

test('a switch is saved only when the server confirms it', async () => {
  assert.equal((await load(async () => ({ record_calls: false })).save('record_calls', false)).record_calls, false);
  await assert.rejects(load(async () => ({ record_calls: true })).save('record_calls', false), /Not saved/);
});

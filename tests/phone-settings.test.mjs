import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

class ApiError extends Error {
  constructor(status, message = '', body = null) { super(message); this.status = status; this.body = body; }
  get code() { return this.body?.code; }
}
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

test('only real on / off values are used; a failed read says why', async () => {
  assert.deepEqual(plain(await load(async () => ({ record_calls: true, sms_fallback: 'yes', other: true })).get()), { record_calls: true });
  await assert.rejects(load(async () => { throw new ApiError(404); }).get(), /server is updated/);
  await assert.rejects(load(async () => { throw new ApiError(403, 'Device not registered.'); }).get(), /Device not registered/);
  await assert.rejects(load(async () => { throw new ApiError(500, 'trace'); }).get(), /Could not load\. Try again/);
  await assert.rejects(load(async () => { throw new TypeError('Network request failed'); }).get(), /Check your connection/);
});

test('a switch is saved only when the server confirms it', async () => {
  const calls = [];
  const ok = load(async (url, options) => { calls.push([url, options]); return { record_calls: false }; });
  assert.deepEqual(plain(await ok.save('record_calls', false)), { settings: { record_calls: false } });
  assert.deepEqual(plain(calls), [['/jigsaw/mobile/preferences/', { method: 'PATCH', body: { record_calls: false } }]]);
  await assert.rejects(load(async () => ({ record_calls: true })).save('record_calls', false), /Not saved/);
});

test('an unconfirmed recording stop keeps the saved opt-out and carries the warning', async () => {
  const body = { code: 'recording_stop_unconfirmed', preferences: { record_calls: false, sms_fallback: true } };
  const saved = await load(async () => { throw new ApiError(409, 'Stop not confirmed.', body); }).save('record_calls', false);
  assert.deepEqual(plain(saved), { settings: { record_calls: false, sms_fallback: true }, stopUnconfirmed: 'Stop not confirmed.' });
  await assert.rejects(load(async () => { throw new ApiError(409, 'Session changed.'); }).save('record_calls', false), /Not saved/);
});

test('a refused save shows the server reason; offline is never reported as saved', async () => {
  await assert.rejects(load(async () => { throw new ApiError(403, 'Session revoked.'); }).save('sms_fallback', false), /Session revoked/);
  await assert.rejects(load(async () => { throw new TypeError('Network request failed'); }).save('sms_fallback', false), /Check your connection/);
});

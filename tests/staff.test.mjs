import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

class ApiError extends Error { constructor(status) { super(''); this.status = status; } }
const root = path.resolve(import.meta.dirname, '../src');
function load(file, mocks) {
  const full = path.join(root, file);
  const js = ts.transpileModule(fs.readFileSync(full, 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;
  const module = { exports: {} };
  vm.runInNewContext(js, { module, exports: module.exports, Error, Map, encodeURIComponent, require: (name) => {
    if (name in mocks) return mocks[name];
    return load(path.relative(root, path.resolve(path.dirname(full), `${name}.ts`)), mocks);
  } });
  return module.exports;
}
const person = { uid: 'u1', name: 'Priya Shah', extension: '102', email: 'priya@a.test' };
const service = (apiRequest) => load('services/staffService.ts', { './api': { ApiError, apiRequest }, './callService': { callService: {} }, './config': { SERVICE_MODE: 'live' } });

test('editing staff sends only what changed, for the daily update', async () => {
  const sent = [];
  const s = service(async (url, options) => { sent.push([url, options]); return { ...person, job_title: 'Consultant' }; });
  await s.staffService.update(person, { ...s.staffToForm(person), jobTitle: 'Consultant' });
  assert.deepEqual(JSON.parse(JSON.stringify(sent)), [['/voice/api/colleagues/u1/', { method: 'PATCH', body: { job_title: 'Consultant', ats_sync: 'daily' } }]]);
  await s.staffService.update(person, s.staffToForm(person));
  assert.equal(sent.length, 1, 'no change, no request');
});

test('a staff change the server did not keep is never shown as saved', async () => {
  const s = service(async () => person);
  await assert.rejects(s.staffService.update(person, { ...s.staffToForm(person), jobTitle: 'Consultant' }), /Job Title not saved/);
  const off = service(async () => { throw new ApiError(404); });
  await assert.rejects(off.staffService.update(person, { ...off.staffToForm(person), jobTitle: 'X' }), /not switched on/);
  assert.equal(s.staffFormError(s.staffToForm(person)), null, 'an extension alone is fine');
});

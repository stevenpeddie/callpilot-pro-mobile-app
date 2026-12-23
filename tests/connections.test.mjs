import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

class ApiError extends Error { constructor(status, message = '') { super(message); this.status = status; } }
const load = (apiRequest) => {
  const file = path.resolve(import.meta.dirname, '../src/services/connectionService.ts');
  const js = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  const module = { exports: {} };
  vm.runInNewContext(js, { module, exports: module.exports, Error, Map, require: (n) => n === './api' ? { ApiError, apiRequest } : { SERVICE_MODE: 'live', mockDelay: async () => undefined } });
  return module.exports.connectionService;
};
const plain = (v) => JSON.parse(JSON.stringify(v));

test('only connections the server offers are shown', async () => {
  const rows = { results: [{ key: 'gmail', status: 'connected' }, { key: 'facebook', status: 'available' }, { key: 'myspace', status: 'available' }, { key: 'x', status: 'soon' }] };
  assert.deepEqual(plain(await load(async () => rows).list()), [{ key: 'facebook', state: 'available' }, { key: 'gmail', state: 'connected' }]);
  assert.deepEqual(plain(await load(async () => { throw new ApiError(403); }).list()), []);
  await assert.rejects(load(async () => { throw new ApiError(500); }).list());
});

test('the standard list shows until the server has the address', async () => {
  const service = load(async () => { throw new ApiError(404); });
  const rows = plain(await service.list());
  assert.equal(rows.length, 12);
  assert.ok(rows.every((row) => row.state === 'available' && row.key !== 'tiktok'));
  await assert.rejects(service.connect('gmail'), (error) => error.constructor.name === 'ConnectionNotReadyError');
});

test('connect opens a secure sign-in page, saves a request, or fails', async () => {
  assert.equal(await load(async () => ({ connect_url: 'https://accounts.google.com/x' })).connect('gmail'), 'https://accounts.google.com/x');
  assert.equal(await load(async () => ({ status: 'requested' })).connect('slack'), null);
  await assert.rejects(load(async () => ({ connect_url: 'http://bad.test' })).connect('gmail'), /Could not connect/);
  await assert.rejects(load(async () => ({})).connect('gmail'), /Could not connect/);
});

test('staff see why they cannot connect; already connected just refreshes', async () => {
  await assert.rejects(load(async () => { throw new ApiError(403, 'Ask an administrator.'); }).connect('teams'), /Ask an administrator/);
  assert.equal(await load(async () => { throw new ApiError(409, 'Already connected.'); }).connect('teams'), null);
  await assert.rejects(load(async () => { throw new ApiError(500, 'trace'); }).connect('teams'), /Could not connect/);
});

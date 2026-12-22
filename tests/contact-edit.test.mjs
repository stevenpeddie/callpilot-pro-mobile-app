import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import path from 'node:path';
import vm from 'node:vm';
import ts from 'typescript';

const transpile = (file, req) => {
  const js = ts.transpileModule(fs.readFileSync(path.resolve(import.meta.dirname, '..', file), 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  const module = { exports: {} };
  vm.runInNewContext(js, { module, exports: module.exports, console, setTimeout, Error, Promise, URLSearchParams, Date, require: req });
  return module.exports;
};
const phone = transpile('src/utils/formatPhone.ts', () => ({}));
const edit = transpile('src/utils/contactEdit.ts', () => phone);
const plain = (value) => JSON.parse(JSON.stringify(value));

const original = { name: 'Alex Barker', company: 'Northgate Logistics', email: '', phone: '+44 1632 960001' };

test('only changed fields are sent, and the same number in another format is not a change', () => {
  assert.deepEqual(plain(edit.contactChanges({ ...original, email: ' alex@northgate.test ', phone: '01632 960001' }, original)), {
    email: 'alex@northgate.test',
  });
  assert.deepEqual(plain(edit.contactChanges({ ...original, name: 'Alexandra Barker', company: 'Harbour Foods' }, original)), {
    name: 'Alexandra Barker', company: 'Harbour Foods',
  });
  assert.deepEqual(plain(edit.contactChanges(original, original)), {});
});

test('form errors: name, email, number, and clearing a saved value', () => {
  assert.equal(edit.contactFormError({ ...original, name: ' ' }, original).field, 'name');
  assert.equal(edit.contactFormError({ ...original, email: 'alex@' }, original).field, 'email');
  assert.equal(edit.contactFormError({ ...original, phone: '0770' }, original).field, 'phone');
  assert.equal(edit.contactFormError({ ...original, company: '' }, original).field, 'company');
  assert.equal(edit.contactFormError(original, original), null);
  assert.equal(edit.contactFormError({ name: 'A B', company: '', email: '', phone: '' }).field, 'phone');
});

class ApiError extends Error {
  constructor(status, message = '') { super(message); this.status = status; }
}
function service(reply) {
  const calls = [];
  const exports = transpile('src/services/contactService.ts', (name) => ({
    '../utils/contactEdit': edit,
    './config': { SERVICE_MODE: 'live', mockDelay: async () => undefined },
    './api': { ApiError, apiRequest: async () => [], jigsaw: async (p, method = 'GET', body) => { calls.push([method, p, plain(body ?? null)]); return reply(method, body); } },
    './mappers': { mapContact: (c) => ({ name: c.name, email: c.email, company: c.metadata?.company }) },
    './mobileApi': { mobileApi: {} },
  })[name] ?? {});
  return { api: exports.contactService, calls };
}

test('edit resolves only when the server shows every field saved', async () => {
  const good = service((_m, body) => ({ uid: '1', name: 'Alex Barker', phone: '+441632960001', email: body?.email }));
  await good.api.updateContact('1', { ...original, email: 'a@b.test' }, original, false);
  assert.deepEqual(good.calls, [['PATCH', 'contacts/1/', { email: 'a@b.test' }]]);

  // Server ignores the email: re-read once, then say so.
  const ignores = service(() => ({ uid: '1', name: 'Alex Barker', phone: '+441632960001' }));
  await assert.rejects(ignores.api.updateContact('1', { ...original, email: 'a@b.test' }, original, false), /Email not saved/);
  assert.deepEqual(ignores.calls.map(([m]) => m), ['PATCH', 'GET']);
});

test('a new number sends keep_old and matches in any format', async () => {
  const s = service(() => ({ uid: '1', name: 'Alex Barker', mobile: '+447700900456' }));
  await s.api.updateContact('1', { ...original, phone: '07700 900456' }, original, true);
  assert.deepEqual(s.calls[0][2], { phone: '07700 900456', keep_old: true });
});

test('add contact needs a real saved record', async () => {
  const form = { name: 'Priya Rao', company: 'Harbour Foods', email: '', phone: '07700 900456' };
  const ok = service(() => ({ uid: 'new-1' }));
  assert.equal(await ok.api.createContact(form, 'candidate'), 'new-1');
  assert.deepEqual(ok.calls[0], ['POST', 'contacts/', { name: 'Priya Rao', phone: '07700 900456', kind: 'candidate' }]);
  await assert.rejects(service(() => null).api.createContact(form, 'client'), /Not saved/);
  await assert.rejects(service(() => { throw new ApiError(405); }).api.createContact(form, 'client'), /not switched on/);
});

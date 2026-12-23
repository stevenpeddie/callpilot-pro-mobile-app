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
const country = transpile('src/utils/country.ts', () => ({}));
const edit = transpile('src/utils/contactEdit.ts', (name) => (name === './country' ? country : phone));
const plain = (value) => JSON.parse(JSON.stringify(value));

const original = {
  ...plain(edit.emptyContactForm()),
  firstName: 'Alex', lastName: 'Barker', company: 'Northgate Logistics', workPhone: '+44 1632 960001',
};

test('a landline opens as Office, a mobile as Mobile, and a full name is split', () => {
  const form = edit.contactToForm({ id: '1', name: 'Alex van Barker', phone: '+441632960001', category: 'client', isFavourite: false });
  assert.deepEqual([form.firstName, form.lastName, form.workPhone, form.mobile], ['Alex', 'van Barker', '+44 1632 960001', '']);
  assert.equal(edit.emptyContactForm('+447700900456').mobile, '+44 7700 900456');
});

test('only changed fields are sent, marked for the daily CRM / ATS update', () => {
  const changes = edit.contactChanges({ ...original, email: ' a@b.test ', workPhone: '01632 960001', city: 'Falkirk' }, original);
  assert.deepEqual(plain(changes), { email: 'a@b.test', city: 'Falkirk' });
  assert.deepEqual(plain(edit.toApiChanges(changes)), { email: 'a@b.test', city: 'Falkirk', ats_sync: 'daily' });
  assert.deepEqual(plain(edit.contactChanges(original, original)), {});
});

test('form errors: name, number and email', () => {
  assert.equal(edit.contactFormError({ ...original, firstName: '', lastName: ' ' }, original).field, 'firstName');
  assert.equal(edit.contactFormError({ ...original, email: 'alex@' }, original).field, 'email');
  assert.equal(edit.contactFormError({ ...original, mobile: '0770' }, original).field, 'mobile');
  assert.equal(edit.contactFormError({ ...original, workPhone: '' }, original).field, 'mobile');
  assert.equal(edit.contactFormError(original, original), null);
});

test('social links: any way it is typed, named by network', () => {
  assert.equal(edit.socialUrl('LinkedIn.com/in/Priya-Rao'), 'https://linkedin.com/in/Priya-Rao');
  assert.equal(edit.socialName('https://www.linkedin.com/in/x'), 'LinkedIn');
  assert.equal(edit.socialName('notlinkedin.com'), 'Website');
  assert.equal(edit.socialUrl('javascript:alert(1)'), '');
  assert.equal(edit.contactFormError({ ...original, social: 'priya rao' }, original).field, 'social');
  assert.equal(edit.contactChanges({ ...original, social: 'x.com/priya' }, original).social, 'https://x.com/priya');
  assert.equal(edit.tidyField('mobile', '07700900456'), '07700 900456');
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
    './mappers': { mapContact: (c) => ({ name: c.name, email: c.email, company: c.company, mobile: c.mobile, workPhone: c.office_phone }) },
    './mobileApi': { mobileApi: {} },
  })[name] ?? {});
  return { api: exports.contactService, calls };
}

test('an edit is one request, and fails when the server did not keep a field', async () => {
  const good = service((_m, body) => ({ uid: '1', name: 'Alex Barker', email: body.email, mobile: '+447700900456' }));
  await good.api.updateContact('1', { ...original, email: 'a@b.test', mobile: '07700 900456' }, original);
  assert.deepEqual(good.calls, [['PATCH', 'contacts/1/', { mobile: '+447700900456', email: 'a@b.test', ats_sync: 'daily' }]]);

  const ignores = service(() => ({ uid: '1', name: 'Alex Barker' }));
  await assert.rejects(ignores.api.updateContact('1', { ...original, email: 'a@b.test' }, original), /Email not saved/);
  assert.equal(ignores.calls.length, 1);
});

test('new contact needs a real saved record', async () => {
  const form = { ...plain(edit.emptyContactForm('07700 900456')), firstName: 'Priya', lastName: 'Rao' };
  const ok = service(() => ({ uid: 'new-1' }));
  assert.equal(await ok.api.createContact(form, 'candidate'), 'new-1');
  assert.deepEqual(ok.calls[0][2], { first_name: 'Priya', last_name: 'Rao', mobile: '+447700900456', ats_sync: 'daily', kind: 'candidate' });
  await assert.rejects(service(() => null).api.createContact(form, 'client'), /Not saved/);
  await assert.rejects(service(() => { throw new ApiError(405); }).api.createContact(form, 'client'), /not switched on/);
});

test('numbers go to the server in international form', () => {
  assert.equal(edit.apiPhone('07700 900456'), '+447700900456');
  assert.equal(edit.apiPhone('+44 (0)1632 960001'), '+441632960001');
  assert.equal(edit.apiPhone('0033 1 23 45 67 89'), '+33123456789');
  assert.equal(edit.contactFormError({ ...original, mobile: '7700900456' }, original).field, 'mobile', 'no country code');
  assert.deepEqual(plain(edit.toApiChanges({ workPhone: '' })), { office_phone: '', ats_sync: 'daily' }, 'a cleared number stays cleared');
});

test('countries are shown as names and sent as two-letter codes', () => {
  const form = edit.contactToForm({ id: '1', name: 'A B', phone: '', category: 'client', isFavourite: false, address: { country: 'GB' } });
  assert.equal(form.country, 'United Kingdom');
  for (const typed of ['uk', 'GB', 'united kingdom', 'Scotland']) {
    assert.deepEqual(plain(edit.toApiChanges(edit.contactChanges({ ...original, country: typed }, original))), { country: 'GB', ats_sync: 'daily' });
  }
  assert.equal(country.countryCode("Cote d'Ivoire"), 'CI');
  assert.equal(edit.contactFormError({ ...original, country: 'Narnia' }, original).field, 'country');
  assert.equal(edit.contactFormError({ ...original, country: 'Old text' }, { ...original, country: 'Old text' }), null, 'untouched old data never blocks a save');
  assert.deepEqual(plain(edit.unsavedFields({ country: 'United Kingdom' }, form)), []);
});

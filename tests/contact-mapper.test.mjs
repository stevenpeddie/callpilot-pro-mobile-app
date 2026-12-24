import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

const root = path.resolve(import.meta.dirname, '../src');
const cache = {};
function load(file) {
  if (cache[file]) return cache[file].exports;
  const js = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;
  const module = (cache[file] = { exports: {} });
  vm.runInNewContext(js, { module, exports: module.exports, console, Date, Intl, Map, Set, Error, require: (name) => {
    const base = path.resolve(path.dirname(file), name);
    const found = [`${base}.ts`, `${base}/index.ts`].find((candidate) => name.startsWith('.') && fs.existsSync(candidate));
    return found ? load(found) : {};
  } });
  return module.exports;
}
const { mapContact } = load(path.join(root, 'services/mappers.ts'));
const { contactToForm, unsavedFields } = load(path.join(root, 'utils/contactEdit.ts'));
const base = { uid: '1', name: 'Priya Rao', kind: 'client', phone: '+447700900123' };

test('a cleared field in the saved contact counts as saved', () => {
  const saved = contactToForm(mapContact({ ...base, first_name: 'Priya', last_name: '', mobile: '', office_phone: '+441632960001', metadata: {} }));
  assert.deepEqual([saved.firstName, saved.lastName, saved.mobile, saved.workPhone], ['Priya', '', '', '+44 1632 960001']);
  assert.equal(unsavedFields({ mobile: '', lastName: '' }, saved).length, 0);
  const office = contactToForm(mapContact({ ...base, mobile: '+447700900123', office_phone: '', metadata: { office_phone: '+441632960001' } }));
  assert.equal(office.workPhone, '');
});

test('older contacts with only one phone still show it', () => {
  assert.equal(contactToForm(mapContact({ ...base, mobile: '', office_phone: '' })).mobile, '+44 7700 900123');
  assert.equal(contactToForm(mapContact(base)).firstName, 'Priya');
});

test('a failed CRM / ATS update carries the server explanation', () => {
  assert.equal(mapContact({ ...base, ats_sync_status: 'failed', ats_sync_error: 'Company not found.' }).atsSyncError, 'Company not found.');
  assert.equal(mapContact({ ...base, ats_sync_status: 'synced', ats_sync_error: '' }).atsSyncError, undefined);
});

test('the saved note opens in the editor, so an edit never replaces it unseen', () => {
  assert.equal(contactToForm(mapContact({ ...base, note: 'Prefers mornings.' })).note, 'Prefers mornings.');
  assert.equal(contactToForm(mapContact(base)).note, '');
});

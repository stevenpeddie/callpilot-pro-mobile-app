import assert from 'node:assert/strict';
import test from 'node:test';
import { appendOlder, mergeLatest, nextOffset } from '../src/utils/callPaging.ts';
import { findContactByPhone } from '../src/utils/contactLookup.ts';

const call = (n, extra = {}) => ({
  id: `c${n}`, phoneNumber: '07700900456', direction: 'incoming', channel: 'business', durationSeconds: 1,
  timestamp: new Date(Date.UTC(2026, 0, 1) + n * 60000).toISOString(), isRecorded: false, hasVoicemail: false, ...extra,
});
const range = (from, to) => Array.from({ length: from - to + 1 }, (_, i) => call(from - i));
const ids = (calls) => calls.map((c) => c.id);

test('next offset reads numbers, URLs and the end of the list', () => {
  assert.equal(nextOffset(50, 0, 50), 50);
  assert.equal(nextOffset('https://x/calls/?offset=100&period=all', 50, 50), 100);
  assert.equal(nextOffset(null, 0, 50), null);
});

test('a refresh adds new calls, keeps older pages and drops local placeholders', () => {
  const existing = [call(99, { id: 'call-local-1' }), ...range(10, 1)];
  const merged = mergeLatest(existing, range(12, 8), true);
  assert.equal(merged.reset, false);
  assert.deepEqual(ids(merged.calls), ids(range(12, 1)));
});

test('an unchanged refresh returns the same list, so rows do not re-render', () => {
  const existing = range(10, 1);
  assert.equal(mergeLatest(existing, range(10, 6), true).calls, existing);
});

test('a page that does not join up replaces the list instead of leaving a gap', () => {
  const merged = mergeLatest(range(10, 1), range(200, 151), true);
  assert.equal(merged.reset, true);
  assert.deepEqual(ids(merged.calls), ids(range(200, 151)));
  assert.deepEqual(ids(mergeLatest(range(10, 1), range(3, 1), false).calls), ids(range(3, 1)));
});

test('older pages never duplicate calls that shifted onto them', () => {
  assert.deepEqual(ids(appendOlder(range(10, 5), range(6, 1))), ids(range(10, 1)));
});

test('contact lookup matches like a full scan, quickly', () => {
  const contacts = Array.from({ length: 20000 }, (_, i) => ({ id: `p${i}`, name: `P${i}`, phone: `+4477${String(i).padStart(8, '0')}` }));
  assert.equal(findContactByPhone(contacts, '+44 7700 012345')?.id, 'p12345');
  assert.equal(findContactByPhone(contacts, '7700012345')?.id, 'p12345');
  assert.equal(findContactByPhone(contacts, '12345'), undefined);
  assert.equal(findContactByPhone(undefined, '07700012345'), undefined);
  const start = performance.now();
  for (let i = 0; i < 600; i += 1) findContactByPhone(contacts, '+449999999999');
  assert.ok(performance.now() - start < 100);
});

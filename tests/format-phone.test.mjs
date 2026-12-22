import assert from 'node:assert/strict';
import test from 'node:test';
import { formatPhone, formatUk, transferNumber } from '../src/utils/formatPhone.ts';
import { friendlyCallError, lineStatusText, retryAfterSeconds } from '../src/utils/lineStatus.ts';

test('UK numbers are grouped the way they are written', () => {
  assert.equal(formatPhone('+441218161573'), '+44 121 816 1573');
  assert.equal(formatPhone('01218161573'), '0121 816 1573');
  assert.equal(formatPhone('+447700900456'), '+44 7700 900456');
  assert.equal(formatPhone('07700900456'), '07700 900456');
  assert.equal(formatPhone('+442079460958'), '+44 20 7946 0958');
  assert.equal(formatPhone('02035550190'), '020 3555 0190');
});

test('UK display: mobiles national, other UK numbers +44', () => {
  assert.equal(formatUk('+447700900456'), '07700 900456');
  assert.equal(formatUk('07700900456'), '07700 900456');
  assert.equal(formatUk('01218161573'), '+44 121 816 1573');
  assert.equal(formatUk('+441218161573'), '+44 121 816 1573');
  assert.equal(formatUk('00442079460958'), '+44 20 7946 0958');
  assert.equal(formatUk('+14155550132'), '+1 415 555 0132');
  assert.equal(formatUk('0770'), '0770');
});

test('international numbers keep their country code', () => {
  assert.equal(formatPhone('+8801815553036'), '+880 1815-553036');
  assert.equal(formatPhone('+14155550132'), '+1 415 555 0132');
  assert.ok(formatPhone('+971501234567').startsWith('+971 '));
});

test('short or partial input is left readable', () => {
  assert.equal(formatPhone('123'), '123');
  assert.equal(formatPhone('*21#'), '*21#');
});

test('raw provider errors never reach the keypad', () => {
  const raw = 'Request was throttled. Expected available in 13 seconds.';
  assert.equal(lineStatusText('offline', raw), 'Line busy, retrying…');
  assert.equal(retryAfterSeconds(raw), 13);
  assert.equal(lineStatusText('online', raw), null);
  assert.equal(lineStatusText('offline', 'FanoutWriteIncomplete'), 'Line offline, reconnecting…');
  assert.doesNotMatch(friendlyCallError(new Error(raw)), /throttled|seconds/);
});

test('transfer numbers are sent as digits with an optional leading +', () => {
  assert.equal(transferNumber(' +44 7700 900456 '), '+447700900456');
  assert.equal(transferNumber('07700 900-456'), '07700900456');
  assert.equal(transferNumber('abc'), '');
  assert.equal(transferNumber('+'), '');
});

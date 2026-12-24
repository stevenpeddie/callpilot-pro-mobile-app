import assert from 'node:assert/strict';
import test from 'node:test';
import { isThrottled, lineBadge, reconnectDelayMs } from '../src/utils/lineStatus.ts';

test('429 Retry-After is honoured, capped at 60 s', () => {
  assert.equal(reconnectDelayMs(0, 5), 5500);
  assert.equal(reconnectDelayMs(3, 5), 5500);
  assert.equal(reconnectDelayMs(0, 600), 60500);
});

test('without Retry-After the backoff grows and is bounded', () => {
  assert.equal(reconnectDelayMs(0), 5000);
  assert.equal(reconnectDelayMs(1), 10000);
  assert.equal(reconnectDelayMs(2), 20000);
  assert.equal(reconnectDelayMs(10), 60000);
});

test('server "Line busy" text shows the busy line state', () => {
  assert.equal(isThrottled('Line busy, retrying shortly.'), true);
  assert.equal(lineBadge('offline', 'Line busy, retrying shortly.').text, 'Line busy, retrying');
});

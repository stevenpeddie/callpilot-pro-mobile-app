import assert from 'node:assert/strict';
import test from 'node:test';
import { getInitials } from '../src/utils/getInitials.ts';

test('header initials come from the signed-in user', () => {
  assert.equal(getInitials('Sarah Carter'), 'SC');
  assert.equal(getInitials('S. Carter'), 'SC');
  assert.equal(getInitials('sarah.carter@firm.co.uk'), 'SC');
  assert.equal(getInitials('atik@callpilot.pro'), 'AT');
  assert.equal(getInitials('07700 900123'), '#');
});

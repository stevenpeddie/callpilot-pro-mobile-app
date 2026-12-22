import assert from 'node:assert/strict';
import test from 'node:test';
import {
  callDayLabel, callDetailLine, callKindFrom, callKindOf, isAiScreeningCall, isUnansweredKind,
} from '../src/utils/callKind.ts';

const inbound = { direction: 'inbound', durationSeconds: 245 };

test('the five call kinds come from the server outcome when it is sent', () => {
  assert.equal(callKindFrom({ ...inbound, outcome: 'answered' }), 'received');
  assert.equal(callKindFrom({ ...inbound, direction: 'outbound', outcome: 'answered' }), 'outgoing');
  assert.equal(callKindFrom({ ...inbound, outcome: 'missed', durationSeconds: 0 }), 'missed');
  assert.equal(callKindFrom({ direction: 'outbound', outcome: 'no_answer', durationSeconds: 0 }), 'no_answer');
  assert.equal(callKindFrom({ ...inbound, outcome: 'voicemail' }), 'voicemail');
});

test('older responses without an outcome are still classified', () => {
  assert.equal(callKindFrom(inbound), 'received');
  assert.equal(callKindFrom({ ...inbound, missed: true }), 'missed');
  assert.equal(callKindFrom({ ...inbound, missed: true, hasVoicemail: true }), 'voicemail');
  assert.equal(callKindFrom({ direction: 'outbound', durationSeconds: 61 }), 'outgoing');
  assert.equal(callKindFrom({ direction: 'outbound', durationSeconds: 0 }), 'no_answer');
  assert.equal(callKindFrom({ direction: 'outbound', durationSeconds: 0, status: 'answered' }), 'outgoing');
});

test('details are one line: type, contact type, duration', () => {
  const call = { kind: 'received', direction: 'incoming', durationSeconds: 245 };
  assert.equal(callDetailLine(call, 'Candidate'), 'Received · Candidate · 4:05');
  assert.equal(callDetailLine({ ...call, kind: 'missed' }, 'Candidate'), 'Missed · Candidate');
  assert.equal(callDetailLine({ ...call, kind: 'no_answer' }, 'Candidate'), 'No answer · Candidate');
  assert.equal(callDetailLine({ ...call, kind: 'voicemail', durationSeconds: 38 }, 'Client'), 'Voicemail · Client · 0:38');
  assert.equal(callDetailLine({ ...call, kind: 'outgoing', durationSeconds: 134 }), 'Outgoing · 2:14');
});

test('staff numbers show as Staff, never Candidate', () => {
  const call = { kind: 'received', direction: 'incoming', durationSeconds: 245, isStaff: true };
  assert.equal(callDetailLine(call, 'Candidate'), 'Received · Staff · 4:05');
});

test('AI screening calls are recognised so they can be hidden', () => {
  assert.equal(isAiScreeningCall('ai_screening'), true);
  assert.equal(isAiScreeningCall('voip'), false);
  assert.equal(isAiScreeningCall(undefined), false);
});

test('the Missed tab includes no answer', () => {
  assert.deepEqual(['outgoing', 'received', 'missed', 'no_answer', 'voicemail'].filter(isUnansweredKind), ['missed', 'no_answer']);
});

test('calls saved without a kind fall back to their direction', () => {
  assert.equal(callKindOf({ direction: 'outgoing' }), 'outgoing');
  assert.equal(callKindOf({ direction: 'missed' }), 'missed');
  assert.equal(callKindOf({ direction: 'incoming' }), 'received');
});

test('day headers are Today, Yesterday, then the date', () => {
  const now = new Date(2026, 11, 8, 12, 0, 0);
  assert.equal(callDayLabel(new Date(2026, 11, 8, 9, 0).toISOString(), now), 'Today');
  assert.equal(callDayLabel(new Date(2026, 11, 7, 23, 0).toISOString(), now), 'Yesterday');
  assert.equal(callDayLabel(new Date(2026, 11, 6, 9, 0).toISOString(), now), '6 Dec');
});

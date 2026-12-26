import assert from 'node:assert/strict';
import test from 'node:test';
import {
  atsStatusLabel, attachmentKindFor, displayName, documentNameFromFile, documentTypeLabel, mentionsHours,
} from '../src/utils/messageMeta.ts';
import { ALERT_STYLE, alertDetail, alertNameFromTitle, alertTypeOf, opensARecord, tidyAlerts } from '../src/utils/alertMeta.ts';

test('§5.4 names show in normal capitals, display only', () => {
  assert.equal(displayName('ABDULLAH AL-AZZAWI'), 'Abdullah Al-Azzawi');
  assert.equal(displayName('abir osman'), 'Abir Osman');
  assert.equal(displayName('McDonald Smith'), 'McDonald Smith'); // mixed case left alone
  assert.equal(displayName('jo@example.com'), 'jo@example.com');
});

test('§3.5 / §4.3 PDFs are documents, never "Photo"', () => {
  assert.equal(attachmentKindFor('timesheet.pdf'), 'document');
  assert.equal(attachmentKindFor('x', 'application/pdf'), 'document');
  assert.equal(attachmentKindFor('IMG_0412.jpg'), 'photo');
  assert.equal(attachmentKindFor(null, 'image/heic'), 'photo');
});

test('§3.7 / §4.4 messages with hours are recognised', () => {
  assert.ok(mentionsHours('Worked 40 hours this week'));
  assert.ok(mentionsHours('Mon 8hrs Tue 7.5 hrs'));
  assert.ok(mentionsHours('Hours: 38'));
  assert.ok(!mentionsHours('Call me at 3pm'));
});

test('§7 ATS status wording and document names', () => {
  assert.equal(atsStatusLabel('Documents Received'), 'Pre-Qualified');
  assert.equal(atsStatusLabel('screening_passed'), 'Passed Screening');
  assert.equal(documentTypeLabel('right_to_work'), 'Right to Work');
  assert.equal(documentTypeLabel('unclassified'), undefined);
  assert.equal(documentNameFromFile('received.jpg'), 'Document (being classified)');
  assert.equal(documentNameFromFile('unclassified-8f2a.jpg'), 'Document (being classified)');
});

test('Go-Live alerts: only the six types, everything else dropped, duplicates merged', () => {
  assert.equal(alertTypeOf('new_order'), 'new_order');
  assert.equal(alertTypeOf('client_order', 'New order · Northfield Quarries'), 'new_order');
  assert.equal(alertTypeOf('booking_created'), 'new_booking');
  assert.equal(alertTypeOf('new_enquiry'), 'new_enquiry');
  assert.equal(alertTypeOf('lead', 'New enquiry'), 'new_enquiry');
  assert.equal(alertTypeOf('client_request', 'Terms of Business requested'), 'tob_request');
  assert.equal(alertTypeOf('rates_quote'), 'rates_quote_request');
  assert.equal(alertTypeOf('jobadder_sync_failed', 'FanoutWriteIncomplete'), 'jobadder_save_failed');
  assert.equal(alertTypeOf('document_save_failed'), 'jobadder_save_failed');
  for (const kind of ['documents_received', 'hours_captured', 'missed_call', 'callback_due', 'voicemail',
    'sales_agent_reply', 'tender_found', 'linkedin_post', 'activity_updated', 'credit_limit_declined']) {
    assert.equal(alertTypeOf(kind), null, kind);
  }
  assert.equal(ALERT_STYLE.rates_quote_request.accent, 'amber');
  assert.equal(alertNameFromTitle('New Order · Northfield Quarries'), 'Northfield Quarries');
  assert.equal(alertNameFromTitle('Rates quote request from Dunedin Civils'), 'Dunedin Civils');
  assert.equal(alertNameFromTitle('New Order'), undefined);
  assert.doesNotMatch(alertDetail('jobadder_save_failed', 'FanoutWriteIncomplete at shard 3'), /Fanout/);

  const base = { relatedContactId: 'c1', isRead: true };
  const tidy = tidyAlerts([
    { ...base, id: 'a', type: 'new_order', timestamp: '2026-12-09T10:00:00Z' },
    { ...base, id: 'b', type: 'new_order', timestamp: '2026-12-09T10:05:00Z', isRead: false },
    { ...base, id: 'c', type: 'new_order', timestamp: '2026-12-09T12:00:00Z' },
  ]);
  assert.equal(tidy.length, 2);
  assert.equal(tidy[1].id, 'b');
  assert.equal(tidy[1].isRead, false);
  assert.deepEqual(tidy[1].mergedIds, ['b', 'a']);
});

test('an alert with no record to open is not shown', () => {
  assert.equal(opensARecord({ relatedContactId: 'c1' }), true);
  assert.equal(opensARecord({}), false);
  assert.equal(opensARecord({ relatedContactId: '' }), false);
});

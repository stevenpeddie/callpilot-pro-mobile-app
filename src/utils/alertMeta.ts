/**
 * Alerts (Go-Live pack, server/alerts/alertPolicy.ts): client business only.
 * Documents (an email arrives), hours (Timesheets), missed calls (Calls),
 * Sales Agent / tender / LinkedIn / "activity updated" are never alerts.
 * Pure helpers (no imports) so the rules are tested without React.
 */

export type AlertType =
  | 'new_order'
  | 'new_booking'
  | 'new_enquiry'
  | 'tob_request'
  | 'rates_quote_request'
  | 'jobadder_save_failed';

export const ALERT_TYPES: AlertType[] = [
  'new_order',
  'new_booking',
  'new_enquiry',
  'tob_request',
  'rates_quote_request',
  'jobadder_save_failed',
];

/** Always on; In App / Phone cannot be switched off. */
export const LOCKED_ALERT_TYPES: AlertType[] = ['jobadder_save_failed'];

/** Diamond colour: a key of the theme's ACCENT map. */
export type AlertAccent = 'mint' | 'aiBlue' | 'amber' | 'red';

export const ALERT_STYLE: Record<AlertType, { accent: AlertAccent; title: string; settingsTitle: string }> = {
  new_order: { accent: 'mint', title: 'New Order', settingsTitle: 'New Order' },
  new_booking: { accent: 'mint', title: 'New Booking', settingsTitle: 'New Booking' },
  new_enquiry: { accent: 'aiBlue', title: 'New Enquiry', settingsTitle: 'New Enquiry' },
  tob_request: { accent: 'aiBlue', title: 'Terms Of Business', settingsTitle: 'Terms Of Business Request' },
  rates_quote_request: { accent: 'amber', title: 'Rates Quote', settingsTitle: 'Rates Quote Request' },
  jobadder_save_failed: { accent: 'red', title: 'Not Saved To CRM / ATS', settingsTitle: 'Not Saved To CRM / ATS' },
};

/**
 * Server kinds/titles that are not alerts in the app, even when the server
 * still sends them (older backend): dropped client-side.
 */
const NOT_AN_ALERT =
  /missed|voicemail|voice[\s_-]*mail|call[\s_-]*back|callback|hours?[\s_-]*(captured|logged|received)|timesheet|document|docs?[\s_-]*received|upload|sales[\s_-]*agent|tender|linkedin|activity[\s_-]*updated|observ|screening|pre[\s_-]*qualif|credit|certificate|expir|suggest|decision|command/i;

/** Order matters: the first match wins. */
const TYPES: [AlertType, RegExp][] = [
  ['jobadder_save_failed', /jobadder[\s_-]*save[\s_-]*failed|not[\s_-]*saved|(jobadder|ats|crm|sync|write|fanout|save).*(fail|error|incomplete)|(fail|error).*(jobadder|ats|crm|sync)/i],
  ['tob_request', /terms[\s_-]*of[\s_-]*business|\btob\b|terms[\s_-]*request/i],
  ['rates_quote_request', /rates?[\s_-]*(quote|request)|quote[\s_-]*request|price[\s_-]*request/i],
  ['new_booking', /booking|booked|shift[\s_-]*request/i],
  ['new_order', /\border\b|new[\s_-]*(job|vacancy)|job[\s_-]*(order|created|saved)|vacancy/i],
  ['new_enquiry', /enquir|inquir|\blead\b|new[\s_-]*client/i],
];

/**
 * The pack alert type for a server alert, or null when it is not one of
 * the six alerts (then it is not shown). "Not saved" is checked first so a
 * failed document save still reaches the user.
 */
export function alertTypeOf(kind: string, title = ''): AlertType | null {
  const exact = kind.trim().toLowerCase() as AlertType;
  if (ALERT_TYPES.includes(exact)) return exact;
  const text = `${kind} ${title}`;
  if (TYPES[0][1].test(text)) return 'jobadder_save_failed';
  if (NOT_AN_ALERT.test(text)) return null;
  for (const [type, test] of TYPES) if (test.test(text)) return type;
  return null;
}

/**
 * Looks like an internal/system message: CamelCase identifiers
 * ("FanoutWriteIncomplete"), snake_case codes, stack traces, JSON, HTTP codes.
 */
export function looksLikeSystemText(text?: string | null): boolean {
  if (!text) return false;
  return (
    /\b[A-Z][a-z]+(?:[A-Z][a-z]+){2,}\b/.test(text) ||
    /\b[a-z]+(?:_[a-z]+){2,}\b/.test(text) ||
    /(Traceback|Exception|Error:|\bat \w+\.\w+|\{\s*"|\b[45]\d\d\b.*(error|status))/i.test(text)
  );
}

/**
 * The company / person part of a server title such as
 * "New Order · Northfield Quarries", "New booking - Lothian Groundworks"
 * or "Rates quote request from Dunedin Civils".
 */
export function alertNameFromTitle(rawTitle?: string | null): string | undefined {
  const title = rawTitle?.trim();
  if (!title || looksLikeSystemText(title)) return undefined;
  const match = /\s(?:·|-|–|—|:|from|for)\s+(.+)$/i.exec(title);
  return match?.[1].trim() || undefined;
}

/** Safe detail text: system messages are replaced with plain English. */
export function alertDetail(type: AlertType, rawBody: string): string {
  if (!rawBody?.trim()) return '';
  const body = rawBody.trim().replace(/\s+/g, ' ');
  if (!looksLikeSystemText(body)) return body;
  if (type === 'jobadder_save_failed') return 'Could not be saved to your CRM / ATS';
  return '';
}

export interface MergeableAlert {
  id: string;
  type: AlertType;
  name?: string;
  relatedContactId?: string;
  timestamp: string;
  isRead?: boolean;
  /** Ids of the duplicates folded into this row. */
  mergedIds?: string[];
}

/** An alert is shown only when pressing it opens a record. */
export const opensARecord = (alert: { relatedContactId?: string }): boolean => Boolean(alert.relatedContactId);

/**
 * Merges duplicates — same type and same record within 10 minutes (pack
 * dedupeKey) — keeping the newest. A merged row is unread if any of its
 * duplicates is unread.
 */
export function tidyAlerts<T extends MergeableAlert>(alerts: T[]): T[] {
  const sorted = [...alerts].sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  const byKey = new Map<string, T>();
  for (const alert of sorted) {
    const who = alert.relatedContactId ?? alert.name ?? alert.id;
    const slot = Math.floor(Date.parse(alert.timestamp) / 600000);
    const key = `${alert.type}|${who}|${slot}`;
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, { ...alert, mergedIds: [alert.id] });
      continue;
    }
    existing.mergedIds = [...(existing.mergedIds ?? [existing.id]), alert.id];
    if (!alert.isRead) existing.isRead = false;
  }
  return [...byKey.values()];
}

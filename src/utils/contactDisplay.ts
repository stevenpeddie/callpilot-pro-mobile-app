/**
 * Contact display clean-up (Go-Live pack): clean names and initials, A–Z
 * sections, company names instead of "[object Object]", and hiding
 * deceased / do-not-use / duplicate records. Display only – CRM / ATS
 * records are never changed.
 */
import { ACCENT, CHANNEL_LABEL } from '../theme/accents';
import type { ATSDocument } from '../types/ats';
import { contactCategoryLabel, type Contact } from '../types/contact';
import { normalizePhone } from './formatPhone';

const EXCLUDE = /\b(deceased|do not use|dnu|do not contact|duplicate|delete)\b/i;

/** Hide deceased, do-not-use and duplicate records, and anyone with no number to call. */
export function isHidden(contact: Contact): boolean {
  const raw = `${contact.name} ${contact.atsStatus ?? ''} ${contact.warning ?? ''}`;
  return EXCLUDE.test(raw) || !contact.phone;
}

/**
 * "Gary Walter Scott -221560" → "Gary Walter Scott"; "Mohammad .salh" → "Mohammad Salh";
 * "David @LS" → "David"; "Showkat Aziz (Russell)" stays as it is.
 */
export function cleanName(name: string): string {
  const n = name
    .replace(/\s*@\S+/g, ' ') // JobAdder company tag "@LS"
    .replace(/\s*-?\s*\d{4,}\b/g, ' ') // ID numbers
    .replace(/\((deceased|dnu|do not use)\)/gi, ' ')
    .replace(/(^|\s)[.\-_,;:]+/g, '$1') // leading dots / dashes on words
    .replace(/[.\-_,;:]+(\s|$)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
  return n
    .split(' ')
    .map((w) => (w.startsWith('(') ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(' ');
}

/** First letter of the first and last real words. "Showkat Aziz (Russell)" → "SA"; "" = person icon. */
export function initials(name: string): string {
  const words = name
    .replace(/\([^)]*\)/g, ' ')
    .split(/\s+/)
    .filter((w) => /^\p{L}/u.test(w));
  if (words.length === 0) return '';
  const first = words[0][0];
  const last = words.length > 1 ? words[words.length - 1][0] : '';
  return (first + last).toUpperCase();
}

/** "A"–"Z" or "#"; never "-", ".", "(" or "@". */
export function section(name: string): string {
  const ch = name.charAt(0).toUpperCase();
  return /[A-Z]/.test(ch) ? ch : '#';
}

/** JobAdder sends client companies as objects; fixes "[object Object]". */
export function companyName(company: unknown): string {
  if (!company) return '';
  if (typeof company === 'string') return company;
  if (typeof company === 'object' && 'name' in company) {
    const name = (company as { name?: unknown }).name;
    return typeof name === 'string' ? name : '';
  }
  return '';
}

/** "Candidate", "Staff" or "Client · Northfield Quarries". */
export function contactSubtitle(contact: Contact): string {
  const label = contactCategoryLabel[contact.category];
  const co = companyName(contact.company);
  return co && contact.category !== 'candidate' && contact.category !== 'staff' ? `${label} · ${co}` : label;
}

export interface DisplayContact {
  contact: Contact;
  name: string;
  initials: string;
  subtitle: string;
}

export interface ContactSection {
  title: string;
  data: DisplayContact[];
}

export function toDisplay(contact: Contact): DisplayContact {
  const name = cleanName(contact.name);
  return { contact, name, initials: initials(name), subtitle: contactSubtitle(contact) };
}

/**
 * Visible contacts in A–Z sections, "#" last. The same person on the same
 * number (one CRM record per role) is shown once.
 */
export function buildSections(contacts: Contact[]): ContactSection[] {
  const seen = new Set<string>();
  const rows: DisplayContact[] = [];
  for (const contact of contacts) {
    if (isHidden(contact)) continue;
    const row = toDisplay(contact);
    if (!row.name) continue;
    const key = `${row.name.toLowerCase()}|${normalizePhone(contact.phone)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    rows.push(row);
  }
  rows.sort((a, b) => a.name.localeCompare(b.name, 'en-GB'));
  const map = new Map<string, DisplayContact[]>();
  for (const row of rows) {
    const key = section(row.name);
    const list = map.get(key);
    if (list) list.push(row);
    else map.set(key, [row]);
  }
  return [...map.entries()]
    .sort(([a], [b]) => (a === '#' ? 1 : b === '#' ? -1 : a.localeCompare(b)))
    .map(([title, data]) => ({ title, data }));
}

const DAY = 86_400_000;

function formatDate(iso: string, withYear: boolean): string {
  return new Date(iso).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    ...(withYear ? { year: 'numeric' } : {}),
  });
}

/** Record > Documents second line, with an amber (≤ 90 days) or red (expired) dot. */
export function documentLine(doc: ATSDocument, today = new Date()): { text: string; dot?: string } {
  if (doc.expiresOn && !Number.isNaN(new Date(doc.expiresOn).getTime())) {
    const days = (new Date(doc.expiresOn).getTime() - today.getTime()) / DAY;
    if (days < 0) return { text: `Expired ${formatDate(doc.expiresOn, true)}`, dot: ACCENT.red };
    return { text: `Expires ${formatDate(doc.expiresOn, true)}`, dot: days <= 90 ? ACCENT.amber : undefined };
  }
  const via = !doc.channel ? '' : doc.channel === 'upload' ? ' · Upload' : ` · ${CHANNEL_LABEL[doc.channel]}`;
  if (doc.receivedAt && !Number.isNaN(new Date(doc.receivedAt).getTime())) {
    return { text: `Received ${formatDate(doc.receivedAt, false)}${via}` };
  }
  return { text: 'Saved to the CRM / ATS' };
}

/** "Number updated from WhatsApp · 13 Dec". */
export function numberChangeText(source: string, changedAt: string): string {
  const key = source.toLowerCase();
  const label = key === 'whatsapp' || key === 'sms' || key === 'email' ? CHANNEL_LABEL[key] : 'a message';
  return `Number updated from ${label} · ${formatDate(changedAt, false)}`;
}

/** The banner (with Undo) shows until the server's undo window closes. */
export function isNumberChangeOpen(change: { undoUntil?: string } | undefined, now = new Date()): boolean {
  if (!change) return false;
  return !change.undoUntil || new Date(change.undoUntil).getTime() > now.getTime();
}

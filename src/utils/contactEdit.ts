/**
 * Edit / Add Contact rules: the form, what changed, what is sent, and what the
 * server really saved. Edits are held by CallPilot and go to the CRM / ATS in
 * one update a day (`ats_sync: "daily"`), never one request per edit.
 */
import type { Contact } from '../types/contact';
import { countryCode, countryName } from './country';
import { formatPhone, normalizePhone } from './formatPhone';

export interface ContactForm {
  firstName: string;
  lastName: string;
  company: string;
  jobTitle: string;
  mobile: string;
  workPhone: string;
  email: string;
  /** Main social media page. */
  social: string;
  street: string;
  city: string;
  postcode: string;
  country: string;
  note: string;
}

export type ContactField = keyof ContactForm;

export const FIELD_LABEL: Record<ContactField, string> = {
  firstName: 'First Name',
  lastName: 'Last Name',
  company: 'Company',
  jobTitle: 'Job Title',
  mobile: 'Mobile',
  workPhone: 'Office',
  email: 'Email',
  social: 'Social',
  street: 'Street',
  city: 'Town / City',
  postcode: 'Postcode',
  country: 'Country',
  note: 'Note',
};

/** Field names on the CallPilot contacts API. */
const API_FIELD: Record<ContactField, string> = {
  firstName: 'first_name',
  lastName: 'last_name',
  company: 'company',
  jobTitle: 'job_title',
  mobile: 'mobile',
  workPhone: 'office_phone',
  email: 'email',
  social: 'social_url',
  street: 'street',
  city: 'city',
  postcode: 'postcode',
  country: 'country',
  note: 'note',
};

const FIELDS = Object.keys(FIELD_LABEL) as ContactField[];
const PHONE = /^\+?[0-9 ()-]{10,20}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const isPhone = (field: ContactField) => field === 'mobile' || field === 'workPhone';

const text = (value: unknown) => (typeof value === 'string' ? value : '').replace(/[ \t]+/g, ' ').trim();

/** +44 7700 900456, 0044 7700 900456 and 07700 900456 are the same number. */
function sameNumber(a: string, b: string): boolean {
  const key = (value: string) => normalizePhone(value).replace(/^\+?(00)?44(?=\d{9,10}$)/, '0').replace(/^\+|^00/, '');
  return key(a) === key(b);
}

/** UK landlines and service numbers; everything else can take a text. */
function isLandline(number: string): boolean {
  return /^(\+44|0044|0)[1235689]/.test(normalizePhone(number));
}

/** The API takes international numbers only: "07700 900456" -> "+447700900456"; "" when it is not a full number. */
export function apiPhone(value: string): string {
  const raw = normalizePhone(value).replace(/^00/, '+').replace(/^\+440/, '+44').replace(/^0(?=\d{9,10}$)/, '+44');
  return /^\+[1-9]\d{7,14}$/.test(raw) ? raw : '';
}

export function emptyContactForm(phone = ''): ContactForm {
  const form = Object.fromEntries(FIELDS.map((field) => [field, ''])) as unknown as ContactForm;
  if (phone) form[isLandline(phone) ? 'workPhone' : 'mobile'] = formatPhone(phone);
  return form;
}

export function contactToForm(contact: Contact): ContactForm {
  const [first = '', ...rest] = contact.name.trim().split(/\s+/);
  const mobile = contact.mobile ?? (contact.phone && !isLandline(contact.phone) ? contact.phone : '');
  const work = contact.workPhone ?? (contact.phone && isLandline(contact.phone) ? contact.phone : '');
  return {
    ...emptyContactForm(),
    firstName: contact.firstName ?? first,
    lastName: contact.lastName ?? rest.join(' '),
    company: contact.company ?? '',
    jobTitle: contact.jobTitle ?? '',
    mobile: mobile ? formatPhone(mobile) : '',
    workPhone: work ? formatPhone(work) : '',
    email: contact.email ?? '',
    social: contact.socialUrl ?? '',
    street: contact.address?.street ?? '',
    city: contact.address?.city ?? '',
    postcode: contact.address?.postcode ?? '',
    country: countryName(contact.address?.country ?? ''),
    // Shown for editing: the server replaces the note, it does not add to it.
    note: contact.note ?? '',
  };
}

const NETWORKS: [RegExp, string][] = [
  [/(^|\.)linkedin\.com$/, 'LinkedIn'],
  [/(^|\.)(facebook\.com|fb\.com)$/, 'Facebook'],
  [/(^|\.)instagram\.com$/, 'Instagram'],
  [/(^|\.)(x\.com|twitter\.com)$/, 'X'],
  [/(^|\.)tiktok\.com$/, 'TikTok'],
  [/(^|\.)(youtube\.com|youtu\.be)$/, 'YouTube'],
];

/** "linkedin.com/in/priya" -> "https://linkedin.com/in/priya"; "" when it is not a web link. */
export function socialUrl(value: string): string {
  const raw = value.trim();
  const match = /^(?:https?:\/\/)?((?:[a-z0-9-]+\.)+[a-z]{2,})(\/[^\s]*)?$/i.exec(raw);
  return match ? `https://${match[1].toLowerCase()}${match[2] ?? ''}` : '';
}

/** "LinkedIn", "Facebook"… or "Website" for any other link. */
export function socialName(value: string): string {
  const host = socialUrl(value).split('/')[2] ?? '';
  return NETWORKS.find(([pattern]) => pattern.test(host))?.[1] ?? 'Website';
}

/** Tidies a field when the user leaves it: spaced numbers, lower-case email, full link. */
export function tidyField(field: ContactField, value: string): string {
  const clean = field === 'note' ? value : text(value);
  if (isPhone(field)) return PHONE.test(clean) ? formatPhone(clean) : clean;
  if (field === 'email') return clean.toLowerCase();
  if (field === 'social') return socialUrl(clean) || clean;
  if (field === 'postcode') return clean.toUpperCase();
  if (field === 'country') return countryName(clean);
  return clean;
}

/** First problem in the form, or null. */
export function contactFormError(form: ContactForm, original?: ContactForm): { field: ContactField; message: string } | null {
  if (!text(form.firstName) && !text(form.lastName)) return { field: 'firstName', message: 'Enter a name.' };
  for (const field of ['mobile', 'workPhone'] as const) {
    const value = text(form[field]);
    const changed = !original || !sameNumber(value, original[field]);
    if (value && changed && (!PHONE.test(value) || !apiPhone(value))) return { field, message: 'Enter the full number.' };
  }
  if (!text(form.mobile) && !text(form.workPhone)) return { field: 'mobile', message: 'Enter a mobile or office number.' };
  if (text(form.email) && !EMAIL.test(text(form.email))) return { field: 'email', message: 'Check the email address.' };
  if (text(form.social) && !socialUrl(form.social)) return { field: 'social', message: 'Check the social media link.' };
  const country = text(form.country);
  if (country && country !== original?.country && !countryCode(country)) return { field: 'country', message: 'Check the country.' };
  return null;
}

/** Only the fields that differ, cleaned. An emptied field is sent as "". */
export function contactChanges(form: ContactForm, original: ContactForm): Partial<ContactForm> {
  const changes: Partial<ContactForm> = {};
  for (const field of FIELDS) {
    const next = tidyField(field, field === 'note' ? text(form.note) : form[field]);
    const changed = isPhone(field) ? !sameNumber(next, original[field]) : next !== text(original[field]);
    if (changed) changes[field] = next;
  }
  return changes;
}

export function toApiChanges(changes: Partial<ContactForm>): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  for (const field of FIELDS) {
    const value = changes[field];
    if (value === undefined) continue;
    body[API_FIELD[field]] = isPhone(field) ? apiPhone(value) : field === 'country' ? countryCode(value) : value;
  }
  return { ...body, ats_sync: 'daily' };
}

/** Fields the server's own copy does not show as saved. */
export function unsavedFields(changes: Partial<ContactForm>, saved: Partial<ContactForm>): ContactField[] {
  return FIELDS.filter((field) => {
    const want = changes[field];
    if (want === undefined) return false;
    const have = saved[field] ?? '';
    return isPhone(field) ? !sameNumber(want, have) : text(want).toLowerCase() !== text(have).toLowerCase();
  });
}

/** "Company and Email not saved. Try again." */
export function unsavedText(fields: ContactField[]): string {
  const names = fields.map((field) => FIELD_LABEL[field]);
  const list = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0];
  return `${list} not saved. Try again.`;
}

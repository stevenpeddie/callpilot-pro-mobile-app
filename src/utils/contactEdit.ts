/** Edit Contact / Add Contact form rules: what is valid, what changed, what the server really saved. */
import { formatPhone, normalizePhone } from './formatPhone';

export interface ContactForm {
  name: string;
  company: string;
  email: string;
  phone: string;
}

export type ContactField = keyof ContactForm;

const FIELD_LABEL: Record<ContactField, string> = {
  name: 'Name',
  company: 'Company',
  email: 'Email',
  phone: 'Mobile',
};

const PHONE = /^\+?[0-9 ()-]{10,20}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const text = (value: string | null | undefined) => (value ?? '').replace(/\s+/g, ' ').trim();

/** +44 7700 900456, 0044 7700 900456 and 07700 900456 are the same number. */
function sameNumber(a: string, b: string): boolean {
  const key = (value: string) => normalizePhone(value).replace(/^\+?(00)?44(?=\d{9,10}$)/, '0').replace(/^\+|^00/, '');
  return key(a) === key(b);
}

function same(field: ContactField, a: string, b: string): boolean {
  if (field === 'phone') return sameNumber(a, b);
  return text(a).toLowerCase() === text(b).toLowerCase();
}

/** First problem in the form, or null. `original` is empty when adding a contact. */
export function contactFormError(form: ContactForm, original?: ContactForm): { field: ContactField; message: string } | null {
  if (!text(form.name)) return { field: 'name', message: 'Enter a name.' };
  if (text(form.email) && !EMAIL.test(text(form.email))) return { field: 'email', message: 'Check the email address.' };
  const phone = text(form.phone);
  if (original ? phone && !same('phone', phone, original.phone) && !PHONE.test(phone) : !PHONE.test(phone)) {
    return { field: 'phone', message: 'Enter the full mobile number.' };
  }
  // Clearing a saved value is not sent, so it is refused here instead of silently ignored.
  for (const field of ['phone', 'email', 'company'] as const) {
    if (original && text(original[field]) && !text(form[field])) {
      return { field, message: `${FIELD_LABEL[field]} cannot be left empty.` };
    }
  }
  return null;
}

/** Only the fields that differ, cleaned. Capitals in a name count as a change. */
export function contactChanges(form: ContactForm, original: ContactForm): Partial<ContactForm> {
  const changes: Partial<ContactForm> = {};
  for (const field of ['name', 'company', 'email', 'phone'] as const) {
    const next = text(form[field]);
    const changed = field === 'phone' ? !sameNumber(next, original.phone) : next !== text(original[field]);
    if (next && changed) changes[field] = next;
  }
  return changes;
}

/** Fields the server's own copy does not show as saved. */
export function unsavedFields(
  sent: Partial<ContactForm>,
  saved: { name?: string; company?: string; email?: string; phones: (string | null | undefined)[] },
): ContactField[] {
  return (Object.keys(sent) as ContactField[]).filter((field) => {
    const want = sent[field] ?? '';
    if (field === 'phone') return !saved.phones.some((phone) => phone && sameNumber(phone, want));
    return !same(field, saved[field] ?? '', want);
  });
}

/** "Company and Email not saved to the CRM / ATS." */
export function unsavedText(fields: ContactField[]): string {
  const names = fields.map((field) => FIELD_LABEL[field]);
  const list = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0];
  return `${list} not saved to the CRM / ATS.`;
}

export function emptyContactForm(phone = ''): ContactForm {
  return { name: '', company: '', email: '', phone: phone ? formatPhone(phone) : '' };
}

import type { Contact } from '../types/contact';

const digitsOf = (value: string) => value.replace(/[^\d+#*]/g, '');
const KEY_LENGTH = 6;
type Entry = { phone: string; contact: Contact };

/** One index per contact list, dropped with the list. */
const indexes = new WeakMap<Contact[], Map<string, Entry[]>>();

function indexOf(contacts: Contact[]): Map<string, Entry[]> {
  const cached = indexes.get(contacts);
  if (cached) return cached;
  const index = new Map<string, Entry[]>();
  for (const contact of contacts) {
    const phone = digitsOf(contact.phone ?? '');
    if (phone.length < KEY_LENGTH) continue;
    const key = phone.slice(-KEY_LENGTH);
    const entries = index.get(key);
    if (entries) entries.push({ phone, contact });
    else index.set(key, [{ phone, contact }]);
  }
  indexes.set(contacts, index);
  return index;
}

/**
 * Contact whose number equals, or ends with, the given one (or the reverse).
 * Uses an index on the last digits: call rows and the keypad look numbers up
 * on every render, and scanning thousands of contacts each time froze the app.
 */
export function findContactByPhone(contacts: Contact[] | undefined, phoneNumber: string): Contact | undefined {
  const target = digitsOf(phoneNumber);
  if (target.length < KEY_LENGTH || !contacts) return undefined;
  return indexOf(contacts)
    .get(target.slice(-KEY_LENGTH))
    ?.find(({ phone }) => phone.endsWith(target) || target.endsWith(phone))?.contact;
}

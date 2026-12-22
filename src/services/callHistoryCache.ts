import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Call, Contact } from '../types';
import { API_BASE_URL, tokenStore } from './api';

const KEY = 'callpilot.callHistory.v1';
/** Only the newest calls are kept on the phone. */
const MAX_CALLS = 50;

interface CachedHistory {
  calls: Call[];
  contacts: Record<string, Contact>;
}

/** Server + business + user, so one account never sees another's calls. */
function ownerKey(): string | null {
  const email = tokenStore.getCachedUser()?.email;
  return email ? [API_BASE_URL, tokenStore.getSession().organizationUid ?? '', email].join('|') : null;
}

// Writes and clears run in order, so a late save cannot undo a sign-out.
let queue: Promise<void> = Promise.resolve();
const enqueue = (job: () => Promise<void>) => {
  queue = queue.then(job).catch(() => undefined);
  return queue;
};

/** The last call list seen on this phone; shown while fresh calls load. */
export const callHistoryCache = {
  async read(): Promise<CachedHistory | null> {
    try {
      const owner = ownerKey();
      const text = owner ? await AsyncStorage.getItem(KEY) : null;
      if (!text) return null;
      const saved = JSON.parse(text) as CachedHistory & { owner?: string };
      if (saved.owner !== owner || !Array.isArray(saved.calls)) return null;
      return { calls: saved.calls, contacts: saved.contacts ?? {} };
    } catch {
      return null;
    }
  },

  write(calls: Call[], contacts: Record<string, Contact>): Promise<void> {
    const owner = ownerKey();
    if (!owner) return Promise.resolve();
    const latest = calls.slice(0, MAX_CALLS);
    const used: Record<string, Contact> = {};
    for (const { contactId } of latest) if (contactId && contacts[contactId]) used[contactId] = contacts[contactId];
    return enqueue(async () => {
      if (ownerKey() === owner) await AsyncStorage.setItem(KEY, JSON.stringify({ owner, calls: latest, contacts: used }));
    });
  },

  clear(): Promise<void> {
    return enqueue(() => AsyncStorage.removeItem(KEY));
  },
};

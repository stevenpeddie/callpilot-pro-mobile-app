import AsyncStorage from '@react-native-async-storage/async-storage';
import { API_BASE_URL, tokenStore } from './api';

/**
 * Last data seen on this phone for one account (server + business + user),
 * shown at once while fresh data loads. Cleared on sign-out.
 */
type ContactsCache = 'contacts-all' | 'contacts-candidate' | 'contacts-client' | 'contacts-supplier' | 'contacts-staff';
export type CacheName = ContactsCache | 'messages' | 'forwarding';

const NAMES: CacheName[] = [
  'contacts-all', 'contacts-candidate', 'contacts-client', 'contacts-supplier', 'contacts-staff', 'messages', 'forwarding',
];
/** The whole contact book saved by earlier versions; removed on sign-out. */
const OLD_KEYS = ['callpilot.cache.contacts.v1'];
const keyFor = (name: CacheName) => `callpilot.cache.${name}.v1`;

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

export const accountCache = {
  async read<T>(name: CacheName): Promise<T | null> {
    try {
      const owner = ownerKey();
      const text = owner ? await AsyncStorage.getItem(keyFor(name)) : null;
      if (!text) return null;
      const saved = JSON.parse(text) as { owner?: string; value?: T };
      return saved.owner === owner && saved.value !== undefined ? saved.value : null;
    } catch {
      return null;
    }
  },

  write<T>(name: CacheName, value: T): Promise<void> {
    const owner = ownerKey();
    if (!owner) return Promise.resolve();
    return enqueue(async () => {
      if (ownerKey() === owner) await AsyncStorage.setItem(keyFor(name), JSON.stringify({ owner, value }));
    });
  },

  clearAll(): Promise<void> {
    return enqueue(() => AsyncStorage.multiRemove([...NAMES.map(keyFor), ...OLD_KEYS]));
  },
};

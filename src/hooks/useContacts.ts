import { keepPreviousData, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { Contact } from '../types';
import { accountCache } from '../services/accountCache';
import { contactService } from '../services/contactService';

/** Contacts kept on the phone for an instant list (the full book still loads). */
const CACHED_CONTACTS = 2000;
const fullListKey = ['contacts', ''] as const;

/** Shows data without marking it fresh, so the network load still runs. */
function showIfLarger(client: QueryClient, list: Contact[]) {
  const current = client.getQueryData<Contact[]>(fullListKey);
  if (!current || list.length > current.length) client.setQueryData(fullListKey, list, { updatedAt: 0 });
}

async function loadFullList(client: QueryClient): Promise<Contact[]> {
  const list = await contactService.getContacts(undefined, (soFar) => showIfLarger(client, soFar));
  void accountCache.write('contacts', list.slice(0, CACHED_CONTACTS));
  return list;
}

export function useDebouncedValue<T>(value: T, delayMs = 300): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(t);
  }, [value, delayMs]);
  return debounced;
}

/** ATS contacts; `search` is forwarded to the API (server-side search). */
export function useContacts(search?: string, enabled = true) {
  const query = search?.trim() ?? '';
  const client = useQueryClient();
  const full = !query;

  // The last list seen on this phone shows at once while the fresh one loads.
  useEffect(() => {
    if (!full || !enabled || client.getQueryData(fullListKey)) return;
    let active = true;
    void accountCache.read<Contact[]>('contacts').then((cached) => {
      if (active && cached?.length && !client.getQueryData(fullListKey)) showIfLarger(client, cached);
    });
    return () => {
      active = false;
    };
  }, [client, enabled, full]);

  return useQuery({
    queryKey: ['contacts', query.toLowerCase()],
    queryFn: () => (full ? loadFullList(client) : contactService.getContacts(query)),
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function useContact(id: string | undefined): Contact | undefined {
  const { data } = useContacts();
  const fallback = useQuery({
    queryKey: ['contact', id],
    queryFn: () => contactService.getContactById(id ?? ''),
    enabled: Boolean(id) && !data?.some((c) => c.id === id),
  });
  return useMemo(() => {
    if (!id) return undefined;
    return data?.find((c) => c.id === id) ?? fallback.data ?? undefined;
  }, [data, fallback.data, id]);
}

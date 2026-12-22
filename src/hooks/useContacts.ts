import {
  infiniteQueryOptions,
  useInfiniteQuery,
  useQuery,
  useQueryClient,
  type InfiniteData,
  type QueryClient,
} from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { Contact } from '../types';
import { accountCache } from '../services/accountCache';
import { contactService, type ContactPage } from '../services/contactService';
import { findContactByPhone } from '../utils/contactLookup';

export const CONTACT_KINDS = ['all', 'candidate', 'client', 'supplier', 'staff'] as const;
export type ContactKind = (typeof CONTACT_KINDS)[number];

type ContactPages = InfiniteData<ContactPage>;

export function useDebouncedValue<T>(value: T, delayMs = 200): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(t);
  }, [value, delayMs]);
  return debounced;
}

/** One small page at a time; the first page of each filter is kept on the phone. */
export function contactsQuery(query: string, kind: ContactKind) {
  return infiniteQueryOptions({
    queryKey: ['contacts', query, kind],
    queryFn: async ({ pageParam }): Promise<ContactPage> => {
      const page = await contactService.getContactPage(query, pageParam, kind);
      if (!query && pageParam === 0) void accountCache.write(`contacts-${kind}`, page);
      return page;
    },
    initialPageParam: 0,
    getNextPageParam: (page: ContactPage) => page.next,
  });
}

/** Puts the last list seen on this phone on screen; the fresh page still loads behind it. */
async function showSavedPage(client: QueryClient, kind: ContactKind) {
  const { queryKey } = contactsQuery('', kind);
  if (client.getQueryData(queryKey)) return;
  const saved = await accountCache.read<ContactPage>(`contacts-${kind}`);
  if (!saved?.list?.length || client.getQueryData(queryKey)) return;
  client.setQueryData(queryKey, { pages: [saved], pageParams: [0] }, { updatedAt: 0 });
}

/** Saved list first, then one page from the server; more only when scrolling. */
export function useContacts(search?: string, enabled = true, kind: ContactKind = 'all') {
  const query = search?.trim() ?? '';
  const client = useQueryClient();
  useEffect(() => {
    if (enabled && !query) void showSavedPage(client, kind);
  }, [client, enabled, query, kind]);
  const resource = useInfiniteQuery({ ...contactsQuery(query, kind), enabled });
  const data = useMemo(() => {
    if (!resource.data) return undefined;
    const rows = new Map<string, Contact>();
    for (const page of resource.data.pages) for (const contact of page.list) rows.set(contact.id, contact);
    return [...rows.values()];
  }, [resource.data]);
  return { ...resource, data, count: resource.data?.pages[0]?.count };
}

/** Loads the first page of every filter, so pressing one shows its list at once. */
export function usePreloadContactFilters(ready: boolean) {
  const client = useQueryClient();
  useEffect(() => {
    if (!ready) return;
    for (const kind of CONTACT_KINDS) {
      if (kind === 'all') continue;
      void showSavedPage(client, kind).then(() => client.prefetchInfiniteQuery(contactsQuery('', kind)));
    }
  }, [client, ready]);
}

/** Refresh starts again from the first page, however far the list was scrolled. */
export function keepFirstPage(client: QueryClient, query: string, kind: ContactKind) {
  client.setQueryData(contactsQuery(query, kind).queryKey, (current: ContactPages | undefined) =>
    current && current.pages.length > 1
      ? { pages: current.pages.slice(0, 1), pageParams: current.pageParams.slice(0, 1) }
      : current,
  );
}

/** A contact already on the phone from any list loaded so far. */
export function findLoadedContact(client: QueryClient, id: string | undefined): Contact | undefined {
  if (!id) return undefined;
  for (const [, data] of client.getQueriesData<ContactPages>({ queryKey: ['contacts'] })) {
    for (const page of data?.pages ?? []) {
      const found = page.list.find((c) => c.id === id);
      if (found) return found;
    }
  }
  return undefined;
}

/** Digits to search for: the number without its leading 0, 0044 or +44. */
export function searchDigits(phone: string): string {
  return phone.replace(/\D/g, '').replace(/^(0044|44|0)/, '').slice(-10);
}

/**
 * The contact a typed number belongs to: the lists on the phone first, then
 * the server, which searches the whole contact book.
 */
export function useContactByPhone(phone: string): { contact?: Contact; checking: boolean } {
  const { data: loaded } = useContacts();
  const digits = searchDigits(phone);
  const settled = useDebouncedValue(digits);
  const local = findContactByPhone(loaded, phone);
  const searchable = digits.length >= 6 && !local;
  const { data: found, isFetching } = useQuery({
    queryKey: ['contact-by-phone', settled],
    queryFn: () => contactService.getContacts(settled),
    enabled: searchable && settled.length >= 6,
  });
  return {
    contact: local ?? (searchable && settled === digits ? findContactByPhone(found, phone) : undefined),
    checking: searchable && (settled !== digits || isFetching),
  };
}

export function useContact(id: string | undefined): Contact | undefined {
  const { data } = useContacts();
  const fallback = useQuery({
    queryKey: ['contact', id],
    queryFn: async () => (await contactService.getContactById(id ?? '')) ?? null,
    enabled: Boolean(id) && !data?.some((c) => c.id === id),
  });
  return useMemo(() => {
    if (!id) return undefined;
    return data?.find((c) => c.id === id) ?? fallback.data ?? undefined;
  }, [data, fallback.data, id]);
}

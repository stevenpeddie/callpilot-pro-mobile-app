import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { Contact } from '../types';
import { contactService } from '../services/contactService';

export function useDebouncedValue<T>(value: T, delayMs = 300): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(t);
  }, [value, delayMs]);
  return debounced;
}

/** One page on entry; further pages load only when requested by scrolling. */
export function useContacts(search?: string, enabled = true, kind = 'all') {
  const query = search?.trim() ?? '';
  const resource = useInfiniteQuery({
    queryKey: ['contacts', query, kind],
    queryFn: ({ pageParam }) => contactService.getContactPage(query, pageParam, kind),
    initialPageParam: 0,
    getNextPageParam: (page) => page.next,
    enabled,
  });
  const data = useMemo(() => {
    if (!resource.data) return undefined;
    const rows = new Map<string, Contact>();
    for (const page of resource.data.pages) for (const contact of page.list) rows.set(contact.id, contact);
    return [...rows.values()];
  }, [resource.data]);
  return { ...resource, data, count: resource.data?.pages[0]?.count };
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

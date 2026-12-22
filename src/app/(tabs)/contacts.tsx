import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, SectionList, StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { ContactListItem } from '../../components/contacts/ContactListItem';
import { ContactsFilter, FilterChips } from '../../components/contacts/FilterChips';
import { ScreenContainer } from '../../components/layout/ScreenContainer';
import { ScreenHeader } from '../../components/layout/ScreenHeader';
import { AppText } from '../../components/ui/AppText';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { LoadingState } from '../../components/ui/LoadingState';
import { listEnter } from '../../components/ui/motion';
import { useCommunications } from '../../hooks/useCommunications';
import { useContacts } from '../../hooks/useContacts';
import { canManage, useCapabilities } from '../../hooks/useCapabilities';
import { feedback } from '../../services/feedback';
import { contactService } from '../../services/contactService';
import { colors, fontFamily, layout } from '../../theme';
import { Contact } from '../../types';
import { buildSections, cleanName, companyName } from '../../utils/contactDisplay';

/** queued / running sync jobs are in progress (guide section 12). */
const isSyncActive = (status?: string) => status === 'queued' || status === 'running';

function normalise(text: string): string {
  return text.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '');
}

function matchesSearch(contact: Contact, q: string): boolean {
  const digits = q.replace(/[^\d]/g, '');
  const name = normalise(cleanName(contact.name));
  const company = companyName(contact.company);
  return (
    name.includes(q) ||
    // "joh smi" matches "John Smith"
    q.split(/\s+/).every((word) => name.includes(word)) ||
    (digits.length >= 3 && contact.phone.replace(/[^\d]/g, '').includes(digits)) ||
    Boolean(contact.email && normalise(contact.email).includes(q)) ||
    Boolean(company && normalise(company).includes(q))
  );
}

export default function ContactsScreen() {
  const router = useRouter();
  const [tab, setTab] = useState<ContactsFilter>('all');
  const [search, setSearch] = useState('');
  // Rows fade in and rise on first load only; filtering, searching and
  // scrolling show rows straight away.
  const [rowsEnter, setRowsEnter] = useState(true);

  // The whole ATS book is loaded (every page), so search filters instantly
  // as you type and the tab counts match the CRM / ATS.
  const { data: contacts, isLoading, isError, refetch } = useContacts();
  const { startCall } = useCommunications();
  const queryClient = useQueryClient();
  const [syncing, setSyncing] = useState(false);

  // The server refreshes the directory in the background (every 6 hours);
  // admins can also start a full sync. Only an admin sees "Sync now".
  const capabilities = useCapabilities();
  const mayStartSync = canManage(capabilities);

  // Last/current ATS sync job; polled every 3 s only while queued/running.
  const { data: syncJob, refetch: refetchSync } = useQuery({
    queryKey: ['contact-sync'],
    queryFn: () => contactService.getSyncStatus(),
    refetchInterval: (q) => (isSyncActive(q.state.data?.status) ? 3000 : false),
  });

  // When a sync finishes, reload the directory once.
  const lastJobStatus = useRef(syncJob?.status);
  useEffect(() => {
    const before = lastJobStatus.current;
    lastJobStatus.current = syncJob?.status;
    if (isSyncActive(before) && syncJob?.status === 'completed') {
      feedback.refreshed();
      void queryClient.invalidateQueries({ queryKey: ['contacts'] });
    }
  }, [syncJob?.status, queryClient]);

  const startSync = () => {
    if (!mayStartSync || syncing || isSyncActive(syncJob?.status)) return;
    setSyncing(true);
    void contactService
      .syncContacts()
      .then(() => refetchSync())
      .catch(() => undefined)
      .finally(() => setSyncing(false));
  };

  const filtered = useMemo(() => {
    let list = contacts ?? [];
    if (tab !== 'all') list = list.filter((c) => c.category === tab);
    const q = normalise(search.trim());
    if (!q) return list;
    return list.filter((c) => matchesSearch(c, q));
  }, [contacts, tab, search]);

  const sections = useMemo(() => buildSections(filtered), [filtered]);
  const visibleCount = useMemo(() => sections.reduce((n, s) => n + s.data.length, 0), [sections]);
  // Position of each row in the whole list, for the 30 ms stagger.
  const rowIndex = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of sections) for (const row of s.data) map.set(row.contact.id, map.size);
    return map;
  }, [sections]);

  const openContact = (contact: Contact) =>
    router.push({ pathname: '/contact/[id]', params: { id: contact.id } });

  const changeTab = (next: ContactsFilter) => {
    setRowsEnter(false);
    setTab(next);
  };
  const changeSearch = (text: string) => {
    setRowsEnter(false);
    setSearch(text);
  };

  const header = (
    <ScreenHeader
      title="Contacts"
      showSearch
      searchPlaceholder="Search name, number or company"
      searchValue={search}
      onSearchChange={changeSearch}
    />
  );

  const syncRunning = syncing || isSyncActive(syncJob?.status);
  const countText = search.trim()
    ? visibleCount === 1
      ? '1 result'
      : `${visibleCount.toLocaleString('en-GB')} results`
    : visibleCount === 1
      ? '1 contact'
      : `${visibleCount.toLocaleString('en-GB')} contacts`;

  return (
    <ScreenContainer header={header} padded={false}>
      <FilterChips value={tab} onChange={changeTab} />
      {isLoading && !contacts ? (
        <LoadingState label="Loading contacts…" />
      ) : isError && !contacts?.length ? (
        <ErrorState description="Could not load your ATS contacts." onRetry={() => void refetch()} />
      ) : (
        <SectionList
          style={styles.list}
          sections={sections}
          keyExtractor={(row) => row.contact.id}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          stickySectionHeadersEnabled={false}
          keyboardShouldPersistTaps="handled"
          onScrollBeginDrag={() => setRowsEnter(false)}
          initialNumToRender={16}
          ListHeaderComponent={
            <View style={styles.countRow}>
              <AppText variant="caption" numberOfLines={1} style={styles.countText} accessibilityLiveRegion="polite">
                {syncRunning ? `${countText} · syncing with your CRM / ATS` : countText}
              </AppText>
              {mayStartSync && !syncRunning ? (
                <Pressable accessibilityRole="button" onPress={startSync} hitSlop={8}>
                  <AppText style={styles.syncAction} color={colors.aiBlue}>
                    Sync now
                  </AppText>
                </Pressable>
              ) : null}
            </View>
          }
          ListEmptyComponent={
            <EmptyState
              title="No contacts found"
              description={
                search ? `Nothing in your CRM / ATS matches “${search}”.` : 'Contacts from your CRM / ATS will appear here.'
              }
            />
          }
          renderSectionHeader={({ section }) => (
            <AppText variant="sectionTitle" style={styles.sectionLetter}>
              {section.title}
            </AppText>
          )}
          renderItem={({ item }) => (
            <Animated.View entering={rowsEnter ? listEnter(rowIndex.get(item.contact.id) ?? 0) : undefined}>
              <ContactListItem
                row={item}
                onPress={() => openContact(item.contact)}
                onCall={() => startCall(item.contact.phone, item.contact)}
              />
            </Animated.View>
          )}
        />
      )}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  list: {
    flex: 1,
  },
  listContent: {
    paddingBottom: layout.pad,
  },
  countRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: layout.pad,
    paddingTop: layout.headerTop,
  },
  countText: {
    flex: 1,
  },
  syncAction: {
    fontFamily: fontFamily.bold,
    fontSize: 12,
  },
  sectionLetter: {
    fontSize: layout.section,
    paddingHorizontal: layout.pad,
    paddingTop: layout.sectionTop + 8,
    paddingBottom: layout.sectionBottom,
  },
});

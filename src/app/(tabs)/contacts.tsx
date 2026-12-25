import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, SectionList, StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { ContactEditor } from '../../components/contacts/ContactEditor';
import { ContactListItem } from '../../components/contacts/ContactListItem';
import { ContactsFilter, FilterChips } from '../../components/contacts/FilterChips';
import { StaffList } from '../../components/contacts/StaffList';
import { ScreenContainer } from '../../components/layout/ScreenContainer';
import { ScreenHeader } from '../../components/layout/ScreenHeader';
import { AppText } from '../../components/ui/AppText';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { LoadingState } from '../../components/ui/LoadingState';
import { listEnter } from '../../components/ui/motion';
import { useCommunications } from '../../hooks/useCommunications';
import { useContacts, useDebouncedValue } from '../../hooks/useContacts';
import { useMyUserId } from '../../hooks/useMyUserId';
import { canManage, useCapabilities } from '../../hooks/useCapabilities';
import { feedback } from '../../services/feedback';
import type { Colleague } from '../../services/callService';
import { staffService, staffToForm } from '../../services/staffService';
import { contactService, type ContactSyncJob } from '../../services/contactService';
import { colors, fontFamily, layout } from '../../theme';
import { Contact } from '../../types';
import { buildSections } from '../../utils/contactDisplay';

/** Waiting for the provider's next daily allowance: not stuck, and not worth polling. */
const isSyncWaiting = (job?: ContactSyncJob) => Boolean(job?.resume_after && Date.parse(job.resume_after) > Date.now());
/** queued / running sync jobs are in progress (guide section 12). */
const isSyncActive = (job?: ContactSyncJob) =>
  (job?.status === 'queued' || job?.status === 'running') && !isSyncWaiting(job);

export default function ContactsScreen() {
  const router = useRouter();
  const [tab, setTab] = useState<ContactsFilter>('all');
  const [search, setSearch] = useState('');
  // Rows fade in and rise on first load only; filtering, searching and
  // scrolling show rows straight away.
  const [rowsEnter, setRowsEnter] = useState(true);

  const debouncedSearch = useDebouncedValue(search);
  const { data: contacts, count, isLoading, isError, refetch, hasNextPage, fetchNextPage, isFetching, isFetchingNextPage, isFetchNextPageError } = useContacts(debouncedSearch, tab !== 'staff', tab);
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
    refetchInterval: (q) => (isSyncActive(q.state.data) ? 3000 : false),
  });

  // When a sync finishes, reload the directory once.
  const lastJob = useRef(syncJob);
  useEffect(() => {
    const before = lastJob.current;
    lastJob.current = syncJob;
    if (isSyncActive(before) && syncJob?.status === 'completed') {
      feedback.refreshed();
      void queryClient.invalidateQueries({ queryKey: ['contacts'] });
    }
  }, [syncJob, queryClient]);

  const startSync = () => {
    if (!mayStartSync || syncing || isSyncActive(syncJob)) return;
    setSyncing(true);
    void contactService
      .syncContacts()
      .then(() => refetchSync())
      .catch(() => undefined)
      .finally(() => setSyncing(false));
  };

  // Staff is the phone system's own list. It never falls back to CRM / ATS contacts.
  const [editingStaff, setEditingStaff] = useState<Colleague | null>(null);
  const myUserId = useMyUserId();
  const { data: staff, isError: staffFailed, refetch: refetchStaff } = useQuery({
    queryKey: ['call-colleagues'],
    queryFn: () => staffService.list(),
    enabled: tab === 'staff',
    retry: 1,
  });
  // Live changes with every call: read it again on each visit.
  useFocusEffect(
    useCallback(() => {
      if (tab === 'staff') void refetchStaff();
    }, [tab, refetchStaff]),
  );

  // Our own people show under Staff, not mixed into All; a search still finds them.
  const hideStaff = tab === 'all' && !debouncedSearch.trim();
  const sections = useMemo(
    () => buildSections((contacts ?? []).filter((c) => !hideStaff || c.category !== 'staff')),
    [contacts, hideStaff],
  );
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

  const syncRunning = syncing || isSyncActive(syncJob);
  const countText = `${visibleCount.toLocaleString('en-GB')} of ${(count ?? visibleCount).toLocaleString('en-GB')} ${search.trim() ? 'results' : 'contacts'}`;

  return (
    <ScreenContainer header={header} padded={false}>
      <FilterChips value={tab} onChange={changeTab} />
      {tab === 'staff' && !staff ? (
        staffFailed ? (
          <ErrorState description="Could not load your staff." onRetry={() => void refetchStaff()} />
        ) : (
          <LoadingState label="Loading staff…" />
        )
      ) : tab === 'staff' && staff ? (
        <StaffList
          staff={staff}
          search={search}
          myUserId={myUserId}
          onEdit={setEditingStaff}
          onCall={(name, number) => startCall(number, { id: '', name, phone: number, category: 'staff', isFavourite: false })}
        />
      ) : isLoading && !contacts ? (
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
          onEndReached={() => { if (hasNextPage && !isFetching && !isFetchNextPageError) void fetchNextPage(); }}
          onEndReachedThreshold={0.5}
          refreshing={isFetching && !isFetchingNextPage}
          onRefresh={() => void refetch()}
          ListFooterComponent={isFetchingNextPage ? <ActivityIndicator accessibilityLabel="Loading more contacts" /> : isFetchNextPageError ? <ErrorState description="Could not load more contacts." onRetry={() => void fetchNextPage()} /> : undefined}
          ListHeaderComponent={
            <View style={styles.countRow}>
              <AppText variant="caption" numberOfLines={1} style={styles.countText} accessibilityLiveRegion="polite">
                {syncRunning ? `${countText} · syncing with your CRM / ATS` : countText}
              </AppText>
              {mayStartSync && !syncRunning ? (
                <Pressable accessibilityRole="button" onPressIn={feedback.press} onPress={startSync} hitSlop={8}>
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
      {editingStaff ? (
        <ContactEditor
          visible
          staff
          syncNote={editingStaff.ats_sync_supported === false ? 'Saved in CallPilot.' : undefined}
          mode="edit"
          initial={staffToForm(editingStaff)}
          onClose={() => setEditingStaff(null)}
          onSave={async (form) => {
            await staffService.update(editingStaff, form);
            feedback.success();
            await queryClient.invalidateQueries({ queryKey: ['call-colleagues'] });
          }}
        />
      ) : null}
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

import { useRouter } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { CallListItem } from '../../components/calls/CallListItem';
import { VoicemailCard } from '../../components/calls/VoicemailCard';
import { ContactEditor, type NewContactKind } from '../../components/contacts/ContactEditor';
import { ScreenContainer } from '../../components/layout/ScreenContainer';
import { ScreenHeader } from '../../components/layout/ScreenHeader';
import { AppButton } from '../../components/ui/AppButton';
import { AppText } from '../../components/ui/AppText';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { LoadingState } from '../../components/ui/LoadingState';
import { ConnectionStatusBar } from '../../components/calls/ConnectionStatusBar';
import { LineStatusBar } from '../../components/calls/LineStatusBar';
import { LockScreenCallsPrompt } from '../../components/calls/LockScreenCallsPrompt';
import { SegmentedTabs } from '../../components/ui/SegmentedTabs';
import { listEnter } from '../../components/ui/motion';
import { isOwner, useCapabilities } from '../../hooks/useCapabilities';
import { useCommunications } from '../../hooks/useCommunications';
import { useContacts } from '../../hooks/useContacts';
import { useCallStore } from '../../store/callStore';
import { contactService } from '../../services/contactService';
import { feedback } from '../../services/feedback';
import { ACCENT, layout, spacing } from '../../theme';
import { Call, Contact } from '../../types';
import { emptyContactForm, type ContactForm } from '../../utils/contactEdit';
import { findContactByPhone } from '../../utils/contactLookup';
import { callDayLabel, callKindOf, isUnansweredKind } from '../../utils/callKind';

type CallsTab = 'recent' | 'missed' | 'voicemail';

const TABS = [
  { key: 'recent' as const, label: 'All' },
  { key: 'missed' as const, label: 'Missed' },
  { key: 'voicemail' as const, label: 'Voicemail' },
];

/** Selected filter: AI Blue with white writing. */
const TAB_FILL: Record<CallsTab, string> = {
  recent: ACCENT.aiBlue,
  missed: ACCENT.aiBlue,
  voicemail: ACCENT.aiBlue,
};

export default function CallsScreen() {
  const router = useRouter();
  const [tab, setTab] = useState<CallsTab>('recent');
  // Search lives on Contacts in the UI kit; Calls is a plain grouped log.
  const search = '';
  const [expandedVoicemailId, setExpandedVoicemailId] = useState<string | null>(null);
  const [addNumber, setAddNumber] = useState<string | null>(null);

  // Separate selectors: this screen stays mounted behind the keypad and must
  // not re-render on every digit or call-quality reading.
  const status = useCallStore((s) => s.status);
  const calls = useCallStore((s) => s.calls);
  const voicemails = useCallStore((s) => s.voicemails);
  const callContacts = useCallStore((s) => s.callContacts);
  const hasMore = useCallStore((s) => s.nextCallsOffset !== null);
  const moreError = useCallStore((s) => s.loadMoreCallsError);
  const loadingMore = useCallStore((s) => s.loadingMoreCalls);
  const load = useCallStore((s) => s.load);
  const deleteCalls = useCallStore((s) => s.deleteCalls);
  const mayDelete = isOwner(useCapabilities());
  const loadMore = useCallStore((s) => s.loadMoreCalls);
  const markVoicemailRead = useCallStore((s) => s.markVoicemailRead);
  // The contact book is large and only adds names: it waits for the calls.
  const { data: contacts, isError, refetch } = useContacts(undefined, status === 'ready' || status === 'error');
  const { startCall, openConversation } = useCommunications();

  useEffect(() => {
    void load();
  }, [load]);

  // Contact book first, then contacts embedded in the live call feed.
  const contactById = useMemo(() => {
    const map = new Map((contacts ?? []).map((c) => [c.id, c]));
    for (const [id, contact] of Object.entries(callContacts)) {
      if (!map.has(id)) map.set(id, contact);
    }
    return map;
  }, [contacts, callContacts]);

  const filteredCalls = useMemo(() => {
    let list = calls;
    // Missed holds inbound missed calls and outbound calls nobody answered.
    if (tab === 'missed') list = list.filter((c) => isUnansweredKind(callKindOf(c)));
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter((c) => {
      const contact =
        (c.contactId ? contactById.get(c.contactId) : undefined) ??
        findContactByPhone(contacts, c.phoneNumber);
      return (
        c.phoneNumber.toLowerCase().includes(q) ||
        c.contactName?.toLowerCase().includes(q) ||
        contact?.name.toLowerCase().includes(q) ||
        contact?.company?.toLowerCase().includes(q)
      );
    });
  }, [calls, tab, search, contactById, contacts]);

  const filteredVoicemails = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return voicemails;
    return voicemails.filter((v) => {
      const contact =
        (v.contactId ? contactById.get(v.contactId) : undefined) ??
        findContactByPhone(contacts, v.phoneNumber);
      return (
        v.phoneNumber.toLowerCase().includes(q) ||
        contact?.name.toLowerCase().includes(q) ||
        contact?.company?.toLowerCase().includes(q)
      );
    });
  }, [voicemails, search, contactById, contacts]);

  /** Linked contact, else a contact with the same phone number. */
  const contactForCall = (call: Call) =>
    (call.contactId ? contactById.get(call.contactId) : undefined) ??
    findContactByPhone(contacts, call.phoneNumber);

  /** One tap: straight onto the VoIP line, the call screen opens at once. */
  const callBack = (phoneNumber: string, contact?: Contact) => {
    feedback.dial();
    startCall(phoneNumber, contact);
  };

  const addContact = async (form: ContactForm, kind: NewContactKind) => {
    const id = await contactService.createContact(form, kind);
    feedback.success();
    void refetch();
    router.push({ pathname: '/contact/[id]', params: { id } });
  };

  /** Removes it for everyone, so it always asks first. */
  const confirmDelete = (call: Call) => {
    const remove = (scope: 'call' | 'number') => {
      deleteCalls(call.id, scope).then(feedback.success).catch((error: unknown) =>
        Alert.alert('Not Deleted', error instanceof Error ? error.message : 'Check your connection and try again.'));
    };
    const contact = contactForCall(call);
    const removeContact = (id: string) => {
      contactService.deleteContact(id).then(() => { feedback.success(); void load(); void refetch(); }).catch((error: unknown) =>
        Alert.alert('Not Deleted', error instanceof Error ? error.message : 'Check your connection and try again.'));
    };
    Alert.alert('Delete', "This removes it from everyone's call list and voicemail.", [
      { text: 'Delete This Call', style: 'destructive', onPress: () => remove('call') },
      contact
        ? { text: 'Delete Contact And All Calls', style: 'destructive', onPress: () => removeContact(contact.id) }
        : { text: 'Delete All From This Number', style: 'destructive', onPress: () => remove('number') },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  const openCall = (call: Call) => {
    const contact = contactForCall(call);
    if (contact) {
      router.push({ pathname: '/contact/[id]', params: { id: contact.id } });
    } else {
      setAddNumber(call.phoneNumber);
    }
  };

  const isLoading = status === 'loading' || status === 'idle';
  // Contacts only enrich names here; a contacts failure must not hide call history.
  const hasError = status === 'error';
  if (isError && __DEV__) console.warn('[calls] contacts failed to load');

  const header = <ScreenHeader title="Calls" />;

  // Calls grouped under Today / Yesterday / date labels, newest first.
  const rows = useMemo(() => groupByDay(filteredCalls), [filteredCalls]);

  let body: React.ReactNode;
  if (isLoading) {
    body = <LoadingState label="Loading calls…" />;
  } else if (hasError) {
    body = (
      <ErrorState
        description="Could not load your call history."
        onRetry={() => {
          void load();
          void refetch();
        }}
      />
    );
  } else if (tab === 'voicemail') {
    body = (
      <Animated.FlatList
        data={filteredVoicemails}
        keyExtractor={(v) => v.id}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        ListEmptyComponent={
          <EmptyState title="No voicemails" description="New voicemails will appear here with a transcript." />
        }
        renderItem={({ item, index }) => {
          const contact =
            (item.contactId ? contactById.get(item.contactId) : undefined) ??
            findContactByPhone(contacts, item.phoneNumber);
          return (
            <Animated.View entering={listEnter(index)}>
              <VoicemailCard
                voicemail={item}
                contact={contact}
                expanded={expandedVoicemailId === item.id}
                onToggleExpanded={() => {
                  setExpandedVoicemailId((cur) => (cur === item.id ? null : item.id));
                  if (expandedVoicemailId !== item.id) markVoicemailRead(item.id);
                }}
                onCallBack={() => callBack(item.phoneNumber, contact)}
                onWhatsApp={
                  contact ? () => openConversation(contact, 'whatsapp') : undefined
                }
              />
            </Animated.View>
          );
        }}
      />
    );
  } else {
    body = (
      <Animated.FlatList
        data={rows}
        initialNumToRender={12}
        maxToRenderPerBatch={12}
        windowSize={7}
        onEndReached={() => { if (hasMore && !loadingMore && !moreError) void loadMore(); }}
        onEndReachedThreshold={0.5}
        ListFooterComponent={loadingMore ? <ActivityIndicator accessibilityLabel="Loading older calls" /> : moreError ? (
          <View style={styles.more}><AppText>{moreError}</AppText><AppButton label="Retry" onPress={() => void loadMore()} variant="secondary" compact /></View>
        ) : undefined}

        keyExtractor={(row) => row.key}
        contentContainerStyle={styles.callListContent}
        showsVerticalScrollIndicator={false}
        ListEmptyComponent={
          <EmptyState
            title={tab === 'missed' ? 'No missed calls' : 'No calls yet'}
            description={
              search
                ? 'No calls match your search.'
                : 'Calls on your business line will appear here.'
            }
          />
        }
        renderItem={({ item: row, index }) => (
          <Animated.View entering={listEnter(index)}>
            {row.kind === 'header' ? (
              <AppText variant="sectionTitle" style={styles.dayLabel}>
                {row.label}
              </AppText>
            ) : (
              <CallListItem
                call={row.call}
                contact={contactForCall(row.call)}
                onPress={() => openCall(row.call)}
                onAddUnknown={() => setAddNumber(row.call.phoneNumber)}
                onCallBack={() => callBack(row.call.phoneNumber, contactForCall(row.call))}
                onDelete={mayDelete ? () => confirmDelete(row.call) : undefined}
              />
            )}
          </Animated.View>
        )}
      />
    );
  }

  return (
    <ScreenContainer header={header} padded={false}>
      <View style={styles.tabs}>
        <ConnectionStatusBar />
        <LineStatusBar />
        <LockScreenCallsPrompt />
        <SegmentedTabs tabs={TABS} selected={tab} onSelect={setTab} selectedColors={TAB_FILL} />
      </View>
      <View style={styles.list}>{body}</View>

      <ContactEditor
        visible={addNumber !== null}
        mode="add"
        initial={emptyContactForm(addNumber ?? '')}
        onClose={() => setAddNumber(null)}
        onSave={addContact}
      />
    </ScreenContainer>
  );
}

type CallRow =
  | { kind: 'header'; key: string; label: string }
  | { kind: 'call'; key: string; call: Call };

function groupByDay(calls: Call[]): CallRow[] {
  const rows: CallRow[] = [];
  let current = '';
  // Newest first, so each day gets exactly one heading.
  const sorted = [...calls].sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  for (const call of sorted) {
    const label = callDayLabel(call.timestamp);
    if (label !== current) {
      current = label;
      rows.push({ kind: 'header', key: `h-${label}-${call.id}`, label });
    }
    rows.push({ kind: 'call', key: call.id, call });
  }
  return rows;
}

const styles = StyleSheet.create({
  tabs: {
    paddingHorizontal: layout.pad,
    paddingBottom: spacing.sm,
    gap: spacing.sm,
  },
  list: {
    flex: 1,
  },
  listContent: {
    paddingHorizontal: layout.pad,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xxl,
  },
  callListContent: {
    paddingBottom: spacing.sm,
  },
  more: {
    alignItems: 'center',
    paddingVertical: spacing.lg,
  },
  dayLabel: {
    paddingTop: layout.sectionTop + spacing.sm,
    paddingBottom: layout.sectionBottom + spacing.xs,
    paddingHorizontal: layout.pad,
  },
});

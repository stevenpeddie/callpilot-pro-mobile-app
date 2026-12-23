import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { Plus } from 'lucide-react-native';
import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { ScreenContainer } from '../../components/layout/ScreenContainer';
import { ScreenHeader } from '../../components/layout/ScreenHeader';
import { ConnectionGrid, CONNECTIONS_QUERY } from '../../components/messages/ConnectionGrid';
import { ConversationListItem } from '../../components/messages/ConversationListItem';
import { AppText } from '../../components/ui/AppText';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { LoadingState } from '../../components/ui/LoadingState';
import { SegmentedTabs } from '../../components/ui/SegmentedTabs';
import { listEnter, listLayout, newItemEnter, PressableScale } from '../../components/ui/motion';
import { useContacts } from '../../hooks/useContacts';
import { connectionService } from '../../services/connectionService';
import { mergeConversationsByContact } from '../../services/mappers';
import { useMessageStore } from '../../store/messageStore';
import { ACCENT, CHANNEL_COLOUR, CHANNEL_LABEL, colors, fontFamily, spacing } from '../../theme';

type MessagesTab = 'all' | 'whatsapp' | 'sms' | 'email' | 'other';

const TABS = [
  { key: 'all' as const, label: 'All' },
  { key: 'whatsapp' as const, label: CHANNEL_LABEL.whatsapp },
  { key: 'sms' as const, label: CHANNEL_LABEL.sms },
  { key: 'email' as const, label: CHANNEL_LABEL.email },
  { key: 'other' as const, label: 'Other' },
];

/** The selected filter takes its channel colour; "All" is AI Blue. */
const TAB_COLOURS: Record<MessagesTab, string> = { all: ACCENT.aiBlue, other: ACCENT.aiBlue, ...CHANNEL_COLOUR };

export default function MessagesScreen() {
  const router = useRouter();
  const [tab, setTab] = useState<MessagesTab>('all');
  // Conversations newer than this arrived while the list was open (they slide in).
  const [openedAt] = useState(() => Date.now());
  const search = '';
  // Social media, Google and the rest; the page is always reachable, and
  // says so when the server offers none or cannot be read.
  const connections = useQuery({ queryKey: CONNECTIONS_QUERY, queryFn: () => connectionService.list() });
  const { status, conversations, conversationContacts, load } = useMessageStore();
  // Contacts only add names/avatars; threads already carry the contact name,
  // so a failed or slow contact book must never hide the conversations.
  const { data: contacts, refetch: refetchContacts } = useContacts();

  useEffect(() => {
    void load();
  }, [load]);

  const contactById = useMemo(() => {
    const map = new Map((contacts ?? []).map((c) => [c.id, c]));
    for (const [id, contact] of Object.entries(conversationContacts)) {
      if (!map.has(id)) map.set(id, contact);
    }
    return map;
  }, [contacts, conversationContacts]);

  const filtered = useMemo(() => {
    // One row per contact; the channel tabs narrow to that channel's thread.
    const list =
      tab === 'all' || tab === 'other'
        ? mergeConversationsByContact(conversations)
        : [...conversations]
            .filter((c) => (c.channels ? c.channels.includes(tab) : c.channel === tab))
            .sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt));
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter((c) => {
      const contact = contactById.get(c.contactId);
      return (
        contact?.name.toLowerCase().includes(q) ||
        c.contactName?.toLowerCase().includes(q) ||
        contact?.company?.toLowerCase().includes(q) ||
        c.lastMessagePreview.toLowerCase().includes(q) ||
        // Number-only conversations are searchable by their number.
        c.contactId.replace(/\s/g, '').includes(q.replace(/\s/g, ''))
      );
    });
  }, [conversations, tab, search, contactById]);

  const isLoading = status === 'loading' || status === 'idle';
  const hasError = status === 'error';

  const header = <ScreenHeader title="Messages" />;

  return (
    <ScreenContainer header={header} padded={false}>
      <View style={styles.tabs}>
        <SegmentedTabs tabs={TABS} selected={tab} onSelect={setTab} selectedColors={TAB_COLOURS} />
      </View>
      {tab !== 'other' ? (
        <PressableScale accessibilityRole="button" onPress={() => setTab('other')} hitSlop={8} scaleTo={0.95} style={styles.connect}>
          <Plus size={14} color={colors.onAccent} strokeWidth={2.8} />
          <AppText style={styles.connectText} color={colors.onAccent}>
            Connect To
          </AppText>
        </PressableScale>
      ) : null}
      {tab === 'other' ? (
        connections.data?.length ? (
          <ConnectionGrid connections={connections.data} />
        ) : connections.isFetching ? (
          <LoadingState label="Loading connections…" />
        ) : connections.isError ? (
          <ErrorState description="Could not load your connections." onRetry={() => void connections.refetch()} />
        ) : (
          <EmptyState
            title="No connections available"
            description="No connections are set up for your account yet."
            actionLabel="Try again"
            onAction={() => void connections.refetch()}
          />
        )
      ) : isLoading ? (
        <LoadingState label="Loading messages…" />
      ) : hasError ? (
        <ErrorState
          description="Could not load your conversations."
          onRetry={() => {
            void load();
            void refetchContacts();
          }}
        />
      ) : (
        <Animated.FlatList
          data={filtered}
          keyExtractor={(c) => c.id}
          itemLayoutAnimation={listLayout}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <EmptyState
              title={tab === 'all' ? 'No conversations' : `No ${CHANNEL_LABEL[tab]} messages`}
              description={
                search
                  ? 'No conversations match your search.'
                  : tab === 'email'
                    ? 'Emails from your contacts will appear here.'
                    : 'WhatsApp, SMS and Email conversations will appear here.'
              }
            />
          }
          renderItem={({ item, index }) => (
            <Animated.View
              entering={Date.parse(item.lastMessageAt) > openedAt ? newItemEnter() : listEnter(index)}
            >
              <ConversationListItem
                conversation={item}
                contact={contactById.get(item.contactId)}
                onPress={() =>
                  router.push({ pathname: '/chat/[id]', params: { id: item.id } })
                }
              />
            </Animated.View>
          )}
        />
      )}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  connect: {
    alignSelf: 'flex-end',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 30,
    paddingHorizontal: 12,
    marginRight: 20,
    marginBottom: spacing.xs,
    borderRadius: 15,
    backgroundColor: ACCENT.aiBlue,
  },
  connectText: {
    fontFamily: fontFamily.bold,
    fontSize: 12.5,
    lineHeight: 17,
  },
  tabs: {
    paddingHorizontal: 20,
    paddingBottom: spacing.sm,
  },
  listContent: {
    paddingTop: spacing.xs,
    paddingBottom: spacing.xl,
  },
});

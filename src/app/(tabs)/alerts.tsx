import { useRouter } from 'expo-router';
import { Settings2 } from 'lucide-react-native';
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { feedback } from '../../services/feedback';
import { AlertRow } from '../../components/alerts/AlertRow';
import { ScreenContainer } from '../../components/layout/ScreenContainer';
import { ScreenHeader } from '../../components/layout/ScreenHeader';
import { AppText } from '../../components/ui/AppText';
import { EmptyState } from '../../components/ui/EmptyState';
import { ErrorState } from '../../components/ui/ErrorState';
import { IconButton } from '../../components/ui/IconButton';
import { LoadingState } from '../../components/ui/LoadingState';
import { listEnter, listLayout, newItemEnter } from '../../components/ui/motion';
import { useAlertStore } from '../../store/alertStore';
import { colors, fontFamily, spacing } from '../../theme';
import { AppAlert } from '../../types';
import { formatDaySeparator } from '../../utils/formatTime';

type Row =
  | { kind: 'header'; key: string; label: string; first: boolean }
  | { kind: 'alert'; key: string; alert: AppAlert };

export default function AlertsScreen() {
  const router = useRouter();
  const { status, alerts, load, markAlertRead, markAllRead } = useAlertStore();
  // Alerts newer than this arrived while the screen was open (they slide in).
  const [openedAt] = useState(() => Date.now());
  const [expandedId, setExpandedId] = useState<string | null>(null);

  useEffect(() => {
    void load();
  }, [load]);

  // Newest first, one section per day: Today, Yesterday, 12 Mar.
  const rows = useMemo<Row[]>(() => {
    const out: Row[] = [];
    let lastDay = '';
    for (const alert of [...alerts].sort((a, b) => b.timestamp.localeCompare(a.timestamp))) {
      const day = formatDaySeparator(alert.timestamp);
      if (day !== lastDay) {
        out.push({ kind: 'header', key: `h-${day}`, label: day, first: lastDay === '' });
        lastDay = day;
      }
      out.push({ kind: 'alert', key: alert.id, alert });
    }
    return out;
  }, [alerts]);

  // Open goes straight to the record; no pop-up. With no record, the row opens out to show everything.
  const open = (alert: AppAlert) => {
    markAlertRead(alert.id);
    if (alert.relatedContactId) {
      router.push({ pathname: '/contact/[id]', params: { id: alert.relatedContactId } });
    } else {
      setExpandedId((current) => (current === alert.id ? null : alert.id));
    }
  };

  const hasUnread = alerts.some((a) => !a.isRead);
  const header = (
    <ScreenHeader
      title="Alerts"
      action={
        <IconButton
          icon={<Settings2 size={18} color={colors.black} />}
          onPress={() => router.push('/alert-settings')}
          accessibilityLabel="Alert settings"
          size={36}
          backgroundColor={colors.headerControl}
        />
      }
    />
  );

  return (
    <ScreenContainer header={header} padded={false}>
      {status === 'loading' || status === 'idle' ? (
        <LoadingState label="Loading alerts…" />
      ) : status === 'error' ? (
        <ErrorState description="Could not load alerts." onRetry={() => void load()} />
      ) : (
        <Animated.FlatList
          data={rows}
          keyExtractor={(row) => row.key}
          extraData={expandedId}
          itemLayoutAnimation={listLayout}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <EmptyState title="All caught up" description="New client alerts will appear here." />
          }
          renderItem={({ item: row, index }) =>
            row.kind === 'header' ? (
              <View style={styles.sectionRow}>
                <AppText variant="sectionTitle" color={colors.textSecondary}>
                  {row.label}
                </AppText>
                {row.first && hasUnread ? (
                  <Pressable accessibilityRole="button" onPressIn={feedback.press} onPress={markAllRead} hitSlop={10}>
                    <AppText style={styles.markAll}>Mark all read</AppText>
                  </Pressable>
                ) : null}
              </View>
            ) : (
              <Animated.View
                entering={Date.parse(row.alert.timestamp) > openedAt ? newItemEnter() : listEnter(index)}
              >
                <AlertRow
                  alert={row.alert}
                  canOpen={Boolean(row.alert.relatedContactId)}
                  expanded={expandedId === row.alert.id}
                  onOpen={() => open(row.alert)}
                />
              </Animated.View>
            )
          }
        />
      )}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  listContent: {
    paddingBottom: spacing.xl,
  },
  sectionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: spacing.md,
    paddingBottom: spacing.xs,
  },
  markAll: {
    fontFamily: fontFamily.bold,
    fontSize: 13,
    textDecorationLine: 'underline',
  },
});

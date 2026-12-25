import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppAlert } from '../../types';
import { ACCENT, colors, fontFamily, layout, radius } from '../../theme';
import { formatClockTime } from '../../utils/formatTime';
import { ALERT_STYLE } from '../../utils/alertMeta';
import { AppText } from '../ui/AppText';
import { PressableScale } from '../ui/motion';

interface AlertRowProps {
  alert: AppAlert;
  /** Goes straight to the record; opening marks the alert read. */
  onOpen: () => void;
  /** False when the alert has no record to open (the row only marks it read). */
  canOpen: boolean;
  /** Shows all of the wording. An alert with no record opens out here instead. */
  expanded?: boolean;
}

/**
 * One line per alert (Go-Live pack AlertRow): coloured diamond, bold
 * "New Order · Northfield Quarries", detail · time, and an outline "Open".
 * Read alerts are dimmed. No pop-up.
 */
export function AlertRow({ alert, onOpen, canOpen, expanded = false }: AlertRowProps) {
  const style = ALERT_STYLE[alert.type];
  const title = alert.name ? `${style.title} · ${alert.name}` : style.title;
  const time = formatClockTime(alert.timestamp);
  const detail = alert.description ? `${alert.description} · ${time}` : time;
  const unread = !alert.isRead;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={canOpen ? undefined : { expanded }}
      accessibilityLabel={`${title}. ${detail}${unread ? '. Unread' : ''}${canOpen ? '. Open record' : ''}`}
      onPress={onOpen}
      style={({ pressed }) => [styles.row, !unread && !expanded && styles.read, pressed && styles.pressed]}
    >
      <View style={[styles.diamond, { backgroundColor: ACCENT[style.accent] }]} />
      <View style={styles.texts}>
        <AppText numberOfLines={expanded ? undefined : 1} style={[styles.title, unread && styles.titleUnread]}>
          {title}
        </AppText>
        <AppText variant="supporting" numberOfLines={expanded ? undefined : 1} color={colors.textSecondary}>
          {detail}
        </AppText>
      </View>
      {canOpen ? (
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={`Open ${alert.name ?? style.title}`}
          onPress={onOpen}
          hitSlop={6}
          style={styles.open}
        >
          <AppText style={styles.openText}>Open</AppText>
        </PressableScale>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: layout.avatarGap,
    minHeight: 60,
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  read: {
    opacity: 0.55,
  },
  pressed: {
    opacity: 0.6,
  },
  diamond: {
    width: 11,
    height: 11,
    borderRadius: 1.5,
    transform: [{ rotate: '45deg' }],
    marginHorizontal: 4,
  },
  texts: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  title: {
    fontFamily: fontFamily.bold,
    fontSize: 14.5,
  },
  titleUnread: {
    fontFamily: fontFamily.extrabold,
  },
  open: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  openText: {
    fontFamily: fontFamily.bold,
    fontSize: 12.5,
    lineHeight: 17,
  },
});

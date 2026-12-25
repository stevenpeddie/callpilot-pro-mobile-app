import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useConnectionKind } from '../../hooks/useConnectionStatus';
import { useCallStore } from '../../store/callStore';
import { ACCENT, colors, fontFamily, spacing } from '../../theme';
import { showConnectionStrip } from '../../utils/connection';
import { lineBadge } from '../../utils/lineStatus';
import { AppText } from '../ui/AppText';

/**
 * Always says whether this phone can take business calls right now. Hidden only
 * when the phone has no internet, because ConnectionStatusBar says that instead.
 */
export function LineStatusBar() {
  const status = useCallStore((s) => s.voipStatus);
  const detail = useCallStore((s) => s.voipDetail);
  const reconnect = useCallStore((s) => s.reconnectVoip);
  const kind = useConnectionKind();
  if (showConnectionStrip(kind)) return null;
  const badge = lineBadge(status, detail);
  return (
    <View style={styles.row} accessibilityLiveRegion="polite">
      <View style={[styles.dot, { backgroundColor: ACCENT[badge.colour] }]} />
      <AppText style={styles.title}>{badge.title}</AppText>
      <AppText style={styles.text} numberOfLines={1}>{badge.text}</AppText>
      {status === 'offline' ? (
        <Pressable accessibilityRole="button" onPress={reconnect} hitSlop={10}
          style={({ pressed }) => [styles.button, pressed && styles.pressed]}>
          <AppText style={styles.buttonText}>Reconnect</AppText>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 32 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  title: { fontFamily: fontFamily.semibold, fontSize: 15, lineHeight: 20, color: colors.textPrimary },
  text: { flex: 1, fontFamily: fontFamily.regular, fontSize: 13, lineHeight: 17, color: colors.textPrimary },
  button: { borderWidth: 1, borderColor: colors.textPrimary, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 4 },
  buttonText: { fontFamily: fontFamily.semibold, fontSize: 13, lineHeight: 17, color: colors.textPrimary },
  pressed: { opacity: 0.6 },
});

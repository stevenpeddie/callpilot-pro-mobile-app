import React from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useConnectionKind } from '../../hooks/useConnectionStatus';
import { useCallStore } from '../../store/callStore';
import { ACCENT, colors, fontFamily, spacing } from '../../theme';
import { showConnectionStrip } from '../../utils/connection';
import { lineBadge } from '../../utils/lineStatus';
import { AppText } from '../ui/AppText';
import { PressableScale } from '../ui/motion';

/**
 * "Live" when this phone can take business calls, otherwise one Connect button.
 * Hidden only with no internet, because ConnectionStatusBar says that instead.
 */
export function LineStatusBar() {
  const status = useCallStore((s) => s.voipStatus);
  const reconnect = useCallStore((s) => s.reconnectVoip);
  const kind = useConnectionKind();
  if (showConnectionStrip(kind)) return null;
  const badge = lineBadge(status);
  return (
    <View style={styles.row} accessibilityLiveRegion="polite">
      {badge.live ? (
        <>
          <View style={styles.dot} />
          <AppText style={styles.title}>{badge.title}</AppText>
        </>
      ) : (
        <PressableScale accessibilityRole="button" accessibilityLabel={badge.title} accessibilityState={{ busy: badge.busy }}
          disabled={badge.busy} onPress={reconnect} hitSlop={10} scaleTo={0.97} style={styles.button}>
          {badge.busy ? <ActivityIndicator size="small" color={colors.onAccent} /> : null}
          <AppText style={styles.title} color={colors.onAccent}>{badge.title}</AppText>
        </PressableScale>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 32 },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: ACCENT.mint },
  title: { fontFamily: fontFamily.semibold, fontSize: 15, lineHeight: 20 },
  button: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, height: 32, borderRadius: 999, paddingHorizontal: 16, backgroundColor: ACCENT.aiBlue },
});

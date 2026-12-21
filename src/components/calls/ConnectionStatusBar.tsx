import React from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeOut, ReduceMotion } from 'react-native-reanimated';
import { useConnectionKind, useInitialConnection } from '../../hooks/useConnectionStatus';
import { colors, fontFamily, spacing } from '../../theme';
import { OFFLINE_TEXT, showConnectionStrip } from '../../utils/connection';
import { AppText } from '../ui/AppText';

/**
 * Strip at the top of Calls and Keypad (design 22 Connection Status). Hidden
 * while online; only a red dot + "No Internet Connection · Reconnecting
 * automatically" + Offline when the phone has no connection.
 */
export function ConnectionStatusBar() {
  useInitialConnection();
  const kind = useConnectionKind();
  if (!showConnectionStrip(kind)) return null;
  const text = OFFLINE_TEXT;
  return (
    <Animated.View
      entering={FadeIn.duration(250).reduceMotion(ReduceMotion.System)}
      exiting={FadeOut.duration(150).reduceMotion(ReduceMotion.System)}
      style={styles.strip}
      accessibilityRole="summary"
      accessibilityLabel={`${text.title}. ${text.subtitle}. ${text.tag}`}
      accessibilityLiveRegion="polite"
    >
      <View style={styles.dot} />
      <View style={styles.texts}>
        <AppText style={styles.title} numberOfLines={1}>{text.title}</AppText>
        <AppText style={styles.subtitle} numberOfLines={1}>{text.subtitle}</AppText>
      </View>
      <View style={styles.tag}>
        <AppText style={styles.tagText}>{text.tag}</AppText>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  strip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  dot: { width: 9, height: 9, borderRadius: 4.5, backgroundColor: colors.red },
  texts: { flex: 1, gap: 1 },
  title: { fontFamily: fontFamily.semibold, fontSize: 15, lineHeight: 20, color: colors.textPrimary },
  subtitle: { fontFamily: fontFamily.regular, fontSize: 13, lineHeight: 17, color: colors.textPrimary },
  tag: {
    borderWidth: 1,
    borderColor: colors.textPrimary,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 2,
  },
  tagText: { fontFamily: fontFamily.semibold, fontSize: 12, lineHeight: 16, color: colors.textPrimary },
});

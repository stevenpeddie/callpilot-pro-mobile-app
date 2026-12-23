import React, { useCallback, useEffect, useState } from 'react';
import { AppState, Platform, Pressable, StyleSheet, View } from 'react-native';
import { feedback } from '../../services/feedback';
import { nativeCallPush } from '../../../modules/callpilot-keepalive/src';
import { colors, fontFamily, spacing } from '../../theme';
import { AppText } from '../ui/AppText';

/**
 * Android 14+ only: if "full-screen notifications" are off for CallPilot,
 * business calls will not ring over the lock screen. Shows once per check,
 * re-checks when the user returns from Settings.
 */
export function LockScreenCallsPrompt() {
  const [blocked, setBlocked] = useState(false);
  const check = useCallback(() => {
    if (Platform.OS !== 'android' || !nativeCallPush.available) return;
    setBlocked(!nativeCallPush.fullScreenCallsAllowed());
  }, []);

  useEffect(() => {
    const timer = setTimeout(check, 0);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') check();
    });
    return () => {
      clearTimeout(timer);
      sub.remove();
    };
  }, [check]);

  if (!blocked) return null;
  return (
    <View style={styles.card} accessibilityRole="alert">
      <View style={styles.diamond} />
      <View style={styles.texts}>
        <AppText style={styles.title}>Calls Will Not Ring On The Lock Screen</AppText>
        <AppText style={styles.subtitle}>Allow full-screen notifications for CallPilot.</AppText>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Allow full-screen notifications"
        onPressIn={feedback.press}
        onPress={() => nativeCallPush.openFullScreenIntentSettings()}
        hitSlop={8}
      >
        <AppText style={styles.link}>Allow ›</AppText>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderWidth: 1.5,
    borderColor: colors.amber,
    borderRadius: 12,
    padding: 12,
  },
  diamond: { width: 10, height: 10, backgroundColor: colors.amber, transform: [{ rotate: '45deg' }] },
  texts: { flex: 1, gap: 1 },
  title: { fontFamily: fontFamily.semibold, fontSize: 14, lineHeight: 19, color: colors.textPrimary },
  subtitle: { fontFamily: fontFamily.regular, fontSize: 13, lineHeight: 17, color: colors.textPrimary },
  link: { fontFamily: fontFamily.semibold, fontSize: 14, color: colors.aiBlue },
});

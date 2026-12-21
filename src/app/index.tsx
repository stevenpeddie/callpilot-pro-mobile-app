import { Image } from 'expo-image';
import { Redirect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { popIn } from '../components/ui/motion';
import { AppText } from '../components/ui/AppText';
import { useAuthStore } from '../store/authStore';
import { colors, isDarkAppearance, spacing } from '../theme';

/** Expo Go ignores the native splash config, so the brand shows here too. */
const MIN_SPLASH_MS = 1400;

export default function Index() {
  const stage = useAuthStore((s) => s.stage);
  const restore = useAuthStore((s) => s.restore);
  const [minTimeElapsed, setMinTimeElapsed] = useState(false);

  useEffect(() => {
    if (stage === 'restoring') void restore();
  }, [stage, restore]);

  useEffect(() => {
    const timer = setTimeout(() => setMinTimeElapsed(true), MIN_SPLASH_MS);
    return () => clearTimeout(timer);
  }, []);

  if (stage === 'restoring' || !minTimeElapsed) {
    return (
      <View style={styles.splash}>
        <StatusBar style={isDarkAppearance ? 'light' : 'dark'} />
        <Animated.View entering={popIn(0, 420)} style={styles.brand}>
          <Image
            source={require('../../assets/images/logo-mark.png')}
            style={styles.logo}
            contentFit="contain"
          />
          <AppText variant="screenTitle" align="center">
            CallPilot
          </AppText>
          <AppText variant="body" color={colors.textMuted} align="center">
            VoIP + Automation + ATS
          </AppText>
        </Animated.View>
        <Animated.View entering={FadeIn.delay(225).duration(400)} style={styles.footer}>
          <ActivityIndicator color={colors.secondary} />
        </Animated.View>
      </View>
    );
  }
  if (stage === 'signedIn') return <Redirect href="/(tabs)/calls" />;
  return <Redirect href="/(auth)/login" />;
}

const styles = StyleSheet.create({
  splash: {
    flex: 1,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brand: {
    alignItems: 'center',
    gap: spacing.sm,
  },
  logo: {
    width: 128,
    height: 128,
    marginBottom: spacing.lg,
  },
  footer: {
    position: 'absolute',
    bottom: 72,
  },
});

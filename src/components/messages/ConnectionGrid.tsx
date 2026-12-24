import { useQueryClient } from '@tanstack/react-query';
import * as WebBrowser from 'expo-web-browser';
import {
  AtSign, BriefcaseBusiness, CalendarDays, Camera, Check, Clock, Hash, Mail, MessagesSquare, Music, Play, Send, Star,
  ThumbsUp, Users,
} from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import { AppState, ScrollView, StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { connectionService, type Connection, type ConnectionKey } from '../../services/connectionService';
import { feedback } from '../../services/feedback';
import { ACCENT, colors, fontFamily, radius, spacing } from '../../theme';
import { AppText } from '../ui/AppText';
import { listEnter, PressableScale } from '../ui/motion';

type Icon = React.ComponentType<{ size?: number; color?: string; strokeWidth?: number }>;

/** One icon family in the CallPilot colours. */
const LOOK: Record<ConnectionKey, { label: string; Icon: Icon; colour: string }> = {
  facebook: { label: 'Facebook', Icon: ThumbsUp, colour: ACCENT.aiBlue },
  instagram: { label: 'Instagram', Icon: Camera, colour: ACCENT.red },
  linkedin: { label: 'LinkedIn', Icon: BriefcaseBusiness, colour: ACCENT.aiBlue },
  x: { label: 'X', Icon: AtSign, colour: ACCENT.aiBlue },
  youtube: { label: 'YouTube', Icon: Play, colour: ACCENT.red },
  tiktok: { label: 'TikTok', Icon: Music, colour: ACCENT.red },
  telegram: { label: 'Telegram', Icon: Send, colour: ACCENT.aiBlue },
  gmail: { label: 'Gmail', Icon: Mail, colour: ACCENT.amber },
  google_calendar: { label: 'Google Calendar', Icon: CalendarDays, colour: ACCENT.mint },
  google_reviews: { label: 'Google Reviews', Icon: Star, colour: ACCENT.amber },
  live_chat: { label: 'Live Chat', Icon: MessagesSquare, colour: ACCENT.mint },
  slack: { label: 'Slack', Icon: Hash, colour: ACCENT.red },
  teams: { label: 'Teams', Icon: Users, colour: ACCENT.mint },
};

export const CONNECTIONS_QUERY = ['connections'];

export function ConnectionGrid({ connections }: { connections: Connection[] }) {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState<ConnectionKey | null>(null);
  const [error, setError] = useState('');

  // Signing in happens on the provider's page: read the real state on return.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void queryClient.invalidateQueries({ queryKey: CONNECTIONS_QUERY });
    });
    return () => subscription.remove();
  }, [queryClient]);

  const connect = async (key: ConnectionKey) => {
    if (busy) return;
    setBusy(key);
    setError('');
    try {
      const url = await connectionService.connect(key);
      if (url) await WebBrowser.openBrowserAsync(url);
      await queryClient.invalidateQueries({ queryKey: CONNECTIONS_QUERY });
      if (!url) feedback.success();
    } catch (failure) {
      setError(`${LOOK[key].label}: ${failure instanceof Error ? failure.message : 'Could not connect. Try again.'}`);
      feedback.error();
    } finally {
      setBusy(null);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      {error ? (
        <AppText variant="bodyMedium" align="center" accessibilityLiveRegion="assertive">
          {error}
        </AppText>
      ) : null}
      <View style={styles.grid}>
        {connections.map(({ key, state }, index) => {
          const { label, Icon, colour } = LOOK[key];
          return (
            <Animated.View key={key} entering={listEnter(index)} style={styles.cell}>
              <View style={styles.tile}>
                <View style={[styles.icon, { backgroundColor: colour }]}>
                  <Icon size={21} color={colors.onAccent} strokeWidth={2.2} />
                </View>
                <AppText style={styles.name} numberOfLines={1} adjustsFontSizeToFit>
                  {label}
                </AppText>
                {state === 'available' ? (
                  <PressableScale
                    accessibilityRole="button"
                    accessibilityLabel={`Connect ${label}`}
                    disabled={busy !== null}
                    onPress={() => void connect(key)}
                    hitSlop={8}
                    scaleTo={0.95}
                    style={[styles.button, styles.connect]}
                  >
                    <AppText style={styles.buttonText} color={colors.onAccent}>
                      Connect
                    </AppText>
                  </PressableScale>
                ) : (
                  <View
                    accessible
                    accessibilityLabel={`${label}: ${state === 'connected' ? 'Connected' : 'Setup requested'}`}
                    style={styles.button}
                  >
                    {state === 'connected' ? (
                      <Check size={14} color={ACCENT.mint} strokeWidth={3} />
                    ) : (
                      <Clock size={13} color={ACCENT.amber} strokeWidth={2.6} />
                    )}
                    <AppText style={styles.buttonText}>{state === 'connected' ? 'Connected' : 'Requested'}</AppText>
                  </View>
                )}
              </View>
            </Animated.View>
          );
        })}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: 16,
    paddingTop: spacing.xs,
    paddingBottom: spacing.xl,
    gap: spacing.md,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    margin: -4,
  },
  cell: {
    width: '33.333%',
    padding: 4,
  },
  tile: {
    alignItems: 'center',
    gap: 8,
    paddingVertical: spacing.md,
    paddingHorizontal: 5,
    borderRadius: radius.lg,
    backgroundColor: colors.lightGrey,
  },
  icon: {
    width: 42,
    height: 42,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  name: {
    fontFamily: fontFamily.bold,
    fontSize: 12.5,
    letterSpacing: -0.2,
    lineHeight: 17,
  },
  button: {
    height: 30,
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    borderRadius: 9,
  },
  connect: {
    backgroundColor: ACCENT.aiBlue,
  },
  buttonText: {
    fontFamily: fontFamily.bold,
    fontSize: 12.5,
    lineHeight: 16,
  },
});

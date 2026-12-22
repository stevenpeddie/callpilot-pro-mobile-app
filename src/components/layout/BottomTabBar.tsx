import { Tabs, useRouter } from 'expo-router';
import { Bell, Grip, MessageCircle, Phone, UserRound } from 'lucide-react-native';
import React, { useEffect, useMemo, useRef } from 'react';
import Animated, {
  Easing,
  ReduceMotion,
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { feedback } from '../../services/feedback';
import { mergeConversationsByContact } from '../../services/mappers';
import { usePop } from '../ui/motion';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAlertStore } from '../../store/alertStore';
import { useMessageStore } from '../../store/messageStore';
import { colors, fontFamily, spacing, typography } from '../../theme';
import { AppText } from '../ui/AppText';

/** Tab bar props as expected by expo-router's vendored bottom-tabs navigator. */
type BottomTabBarProps = Parameters<
  NonNullable<React.ComponentProps<typeof Tabs>['tabBar']>
>[0];

/** Bar items. Keypad opens the /keypad screen; Settings is reached from the header. */
export type TabName = 'calls' | 'messages' | 'keypad' | 'contacts' | 'alerts' | 'settings';

interface TabConfig {
  name: Exclude<TabName, 'settings'>;
  label: string;
  Icon: typeof Phone;
}

const TABS: TabConfig[] = [
  { name: 'calls', label: 'Calls', Icon: Phone },
  { name: 'messages', label: 'Messages', Icon: MessageCircle },
  { name: 'keypad', label: 'Keypad', Icon: Grip },
  { name: 'contacts', label: 'Contacts', Icon: UserRound },
  { name: 'alerts', label: 'Alerts', Icon: Bell },
];

/** Red count badges on Messages (unread conversations) and Alerts (new). */
function useBadges(): Partial<Record<TabName, number>> {
  // Count rows as the Messages list shows them (one per contact), so the
  // badge matches the unread dots.
  const conversations = useMessageStore((s) => s.conversations);
  const unreadMessages = useMemo(
    () => mergeConversationsByContact(conversations).filter((c) => c.unreadCount > 0).length,
    [conversations],
  );
  // Real unread count (missed calls already excluded, duplicates merged).
  const newAlerts = useAlertStore((s) => s.alerts.filter((a) => !a.isRead).length);
  return { messages: unreadMessages, alerts: newAlerts };
}

interface TabItemProps {
  config: TabConfig;
  active: boolean;
  badge?: number;
  onPress: () => void;
}

function TabItem({ config: { label, Icon }, active, badge, onPress }: TabItemProps) {
  const { style: popStyle, pop } = usePop();
  // Active icon scales 1.0 → 1.1 → 1.0 when it becomes active (Fix list §9).
  const wasActive = useRef(active);
  useEffect(() => {
    if (active && !wasActive.current) pop();
    wasActive.current = active;
  }, [active, pop]);
  // Icon and label colour fade to AI Blue in 200 ms. A fade, so it also runs
  // with Reduce Motion on.
  const progress = useSharedValue(active ? 1 : 0);
  useEffect(() => {
    progress.value = withTiming(active ? 1 : 0, {
      duration: 100,
      easing: Easing.out(Easing.cubic),
      reduceMotion: ReduceMotion.Never,
    });
  }, [active, progress]);
  const idleIconStyle = useAnimatedStyle(() => ({ opacity: 1 - progress.value }));
  const activeIconStyle = useAnimatedStyle(() => ({ opacity: progress.value }));
  const labelColorStyle = useAnimatedStyle(() => ({
    color: interpolateColor(progress.value, [0, 1], [colors.black, colors.aiBlue]),
  }));
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityLabel={badge ? `${label}, ${badge} new` : label}
      accessibilityState={{ selected: active }}
      onPress={() => {
        if (!active) feedback.tab();
        onPress();
      }}
      style={({ pressed }) => [styles.tab, pressed && styles.pressed]}
    >
      <Animated.View style={popStyle}>
        <Animated.View style={idleIconStyle}>
          <Icon size={24} color={colors.black} strokeWidth={1.8} />
        </Animated.View>
        <Animated.View style={[StyleSheet.absoluteFill, activeIconStyle]}>
          <Icon size={24} color={colors.aiBlue} strokeWidth={2.2} />
        </Animated.View>
        {badge ? (
          <View style={styles.badge}>
            <AppText style={styles.badgeText} color={colors.onAccent}>
              {String(badge)}
            </AppText>
          </View>
        ) : null}
      </Animated.View>
      <Animated.Text style={[typography.tabLabel, labelColorStyle, active && styles.labelActive]}>
        {label}
      </Animated.Text>
    </Pressable>
  );
}

interface TabBarViewProps {
  activeName: TabName;
  onSelect: (name: TabName) => void;
}

/** Presentational tab bar shared by the tab navigator and detail screens. */
export function TabBarView({ activeName, onSelect }: TabBarViewProps) {
  const insets = useSafeAreaInsets();
  const badges = useBadges();
  return (
    <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, spacing.sm) }]}>
      {TABS.map((config) => (
        <TabItem
          key={config.name}
          config={config}
          active={config.name === activeName}
          badge={badges[config.name]}
          onPress={() => onSelect(config.name)}
        />
      ))}
    </View>
  );
}

/** Tab bar wired to the (tabs) navigator. */
export function BottomTabBar({ state, navigateToTab }: BottomTabBarProps) {
  const router = useRouter();
  const activeName = (state.routes[state.index]?.name ?? 'calls') as TabName;
  return (
    <TabBarView
      activeName={activeName}
      onSelect={(name) => {
        if (name === 'keypad') {
          router.push('/keypad');
          return;
        }
        const route = state.routes.find((r) => r.name === name);
        if (route) navigateToTab(route.key);
      }}
    />
  );
}

interface StandaloneTabBarProps {
  /** Which item to highlight on screens outside the tab navigator. */
  activeName: TabName;
}

/** Tab bar for detail screens outside the tab navigator (Keypad, Contact record). */
export function StandaloneTabBar({ activeName }: StandaloneTabBarProps) {
  const router = useRouter();
  return (
    <TabBarView
      activeName={activeName}
      onSelect={(name) => {
        if (name === activeName) return;
        if (name === 'keypad') router.push('/keypad');
        else router.navigate(`/(tabs)/${name}`);
      }}
    />
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    backgroundColor: colors.white,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    paddingTop: spacing.sm,
    paddingHorizontal: spacing.sm,
  },
  tab: {
    flex: 1,
    minHeight: 52,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  pressed: {
    opacity: 0.6,
  },
  labelActive: {
    fontFamily: fontFamily.extrabold,
  },
  badge: {
    position: 'absolute',
    top: -4,
    right: -10,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 5,
    borderRadius: 9,
    backgroundColor: colors.red,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    fontFamily: fontFamily.extrabold,
    fontSize: 11,
    lineHeight: 14,
  },
});

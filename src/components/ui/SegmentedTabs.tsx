import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, withTiming } from 'react-native-reanimated';
import { feedback } from '../../services/feedback';
import { colors, fontFamily, spacing } from '../../theme';
import { AppText } from './AppText';

export interface SegmentedTab<T extends string> {
  key: T;
  label: string;
}

interface SegmentedTabsProps<T extends string> {
  tabs: SegmentedTab<T>[];
  selected: T;
  onSelect: (key: T) => void;
  /**
   * Optional fill per tab for the selected pill (white writing on it), e.g.
   * Messages: All AI Blue, WhatsApp Mint, SMS AI Blue, Email Amber.
   */
  selectedColors?: Partial<Record<T, string>>;
  /** Lower tabs for forms and settings rows. */
  compact?: boolean;
}

const PAD = spacing.xs;

/**
 * Grey track with a white pill that slides between tabs
 * (Calls, Contacts, Messages filters and Settings status).
 */
export function SegmentedTabs<T extends string>({
  tabs,
  selected,
  onSelect,
  selectedColors,
  compact = false,
}: SegmentedTabsProps<T>) {
  const [containerWidth, setContainerWidth] = useState(0);
  const tabWidth = containerWidth > 0 ? (containerWidth - PAD * 2) / tabs.length : 0;
  const selectedIndex = Math.max(
    0,
    tabs.findIndex((tab) => tab.key === selected),
  );

  const pillStyle = useAnimatedStyle(
    () => ({
      width: tabWidth,
      transform: [
        {
          translateX: withTiming(selectedIndex * tabWidth, {
            duration: 200,
            easing: Easing.out(Easing.cubic),
          }),
        },
      ],
    }),
    [selectedIndex, tabWidth],
  );
  const fill = selectedColors?.[selected];

  return (
    <View
      style={styles.container}
      onLayout={(event) => setContainerWidth(event.nativeEvent.layout.width)}
    >
      {tabWidth > 0 ? (
        <Animated.View style={[styles.pill, fill ? { backgroundColor: fill } : null, pillStyle]} />
      ) : null}
      {tabs.map((tab) => {
        const active = tab.key === selected;
        return (
          <Pressable
            key={tab.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPressIn={feedback.press}
            onPress={() => onSelect(tab.key)}
            style={[styles.tab, compact && styles.tabCompact]}
          >
            <AppText
              style={[active ? styles.labelActive : styles.label, tabs.length > 4 && styles.labelTight]}
              color={active && fill ? colors.onAccent : colors.black}
              numberOfLines={1}
            >
              {tab.label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    backgroundColor: colors.lightGrey,
    borderRadius: 13,
    padding: PAD,
  },
  pill: {
    position: 'absolute',
    top: PAD,
    bottom: PAD,
    left: PAD,
    borderRadius: 10,
    backgroundColor: colors.white,
    shadowColor: '#000000',
    shadowOpacity: 0.12,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    height: 40,
    paddingHorizontal: 2,
  },
  tabCompact: {
    height: 28,
  },
  label: {
    fontFamily: fontFamily.semibold,
    fontSize: 13,
    lineHeight: 18,
  },
  labelTight: {
    fontSize: 12.5,
    letterSpacing: -0.4,
  },
  labelActive: {
    fontFamily: fontFamily.extrabold,
    fontSize: 13,
    lineHeight: 18,
  },
});

import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useDerivedValue, withTiming } from 'react-native-reanimated';
import { colors } from '../../theme';

interface SlimSwitchProps {
  value: boolean;
  onToggle: () => void;
  disabled?: boolean;
  accessibilityLabel: string;
}

const HEIGHT = 20;
const WIDTH = 40;

/**
 * The switch in the Go-Live Settings design: slim track, round teal thumb.
 * Drawn here because each phone's own switch has a different size and colour.
 */
export function SlimSwitch({ value, onToggle, disabled = false, accessibilityLabel }: SlimSwitchProps) {
  const x = useDerivedValue(() => withTiming(value ? WIDTH - HEIGHT : 0, { duration: 120 }), [value]);
  const slide = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ checked: value, disabled }}
      disabled={disabled}
      aria-checked={value}
      onPress={onToggle}
      hitSlop={12}
      style={styles.root}
    >
      <View style={[styles.track, { backgroundColor: value ? colors.mint : colors.disabled }]} />
      <Animated.View style={[styles.thumb, { backgroundColor: value ? '#009688' : '#FFFFFF' }, slide]} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: {
    width: WIDTH,
    height: HEIGHT,
  },
  track: {
    position: 'absolute',
    top: 3,
    left: 0,
    right: 0,
    height: 14,
    borderRadius: 10,
  },
  thumb: {
    width: HEIGHT,
    height: HEIGHT,
    borderRadius: HEIGHT / 2,
    boxShadow: '0px 1px 3px rgba(0, 0, 0, 0.5)',
  },
});

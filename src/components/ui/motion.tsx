import React from 'react';
import { Platform, Pressable, PressableProps, StyleProp, View, ViewStyle } from 'react-native';
import Animated, {
  Easing,
  Keyframe,
  LinearTransition,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { feedback } from '../../services/feedback';

export const AnimatedPressableBase = Animated.createAnimatedComponent(Pressable);

/**
 * Shared spring configs so every interaction feels consistent. All are
 * (near-)critically damped: they settle smoothly without wobbling.
 */
export const springs = {
  press: { damping: 22, stiffness: 420, mass: 0.6 },
  gentle: { damping: 26, stiffness: 260 },
  bouncy: { damping: 20, stiffness: 300 },
} as const;

/** One easing curve for every entrance: fast start, soft landing. */
const easeOut = Easing.bezier(0.22, 1, 0.36, 1);

/**
 * Entrance: a quick, quiet fade. No movement and no staggered delays, so
 * screens appear calm and immediately usable. `_delay` is accepted for
 * existing call sites but ignored on purpose. Honors the OS reduce-motion
 * setting.
 */
export function rise(_delay = 0, duration = 160) {
  // On web, Reanimated keyframe entrances can leave elements absolutely
  // positioned (overlapping layout), so web renders without them.
  if (Platform.OS === 'web') return undefined;
  return new Keyframe({
    0: { opacity: 0 },
    100: { opacity: 1, easing: easeOut },
  })
    .duration(duration)
    .reduceMotion(ReduceMotion.System);
}

/** Entrance for small elements (dialogs, FABs): the same quiet fade. */
export function popIn(_delay = 0, duration = 160) {
  return rise(0, duration);
}

/** Material "standard" motion: 200–300 ms, ease-out. */
export const STANDARD_MS = 240;

/**
 * List rows (calls, messages, contacts, alerts) fade in and rise 8 px,
 * staggered 30 ms per row on first load (Fix list §9). Only the first
 * screenful staggers; later rows (mounted while scrolling) just fade.
 * Reduce Motion: no movement.
 */
export function listEnter(index: number) {
  if (Platform.OS === 'web') return undefined;
  if (index > 14) {
    return new Keyframe({ 0: { opacity: 0 }, 100: { opacity: 1, easing: easeOut } })
      .duration(160)
      .reduceMotion(ReduceMotion.System);
  }
  return new Keyframe({
    0: { opacity: 0, transform: [{ translateY: 8 }] },
    100: { opacity: 1, transform: [{ translateY: 0 }], easing: easeOut },
  })
    .duration(STANDARD_MS)
    .delay(index * 30)
    .reduceMotion(ReduceMotion.System);
}

/**
 * A new alert / conversation that arrives while its list is open slides
 * down into place (Go-Live pack NewItemIn). Reduce Motion: no movement.
 */
export function newItemEnter() {
  if (Platform.OS === 'web') return undefined;
  return new Keyframe({
    0: { opacity: 0, transform: [{ translateY: -16 }] },
    100: { opacity: 1, transform: [{ translateY: 0 }], easing: easeOut },
  })
    .duration(STANDARD_MS)
    .reduceMotion(ReduceMotion.System);
}

/** A sent message slides up from the input and fades in. */
export function sendEnter() {
  if (Platform.OS === 'web') return undefined;
  return new Keyframe({
    0: { opacity: 0, transform: [{ translateY: 16 }] },
    100: { opacity: 1, transform: [{ translateY: 0 }], easing: easeOut },
  })
    .duration(STANDARD_MS)
    .reduceMotion(ReduceMotion.System);
}

/** A received message fades in from the left. */
export function receiveEnter() {
  if (Platform.OS === 'web') return undefined;
  return new Keyframe({
    0: { opacity: 0, transform: [{ translateX: -12 }] },
    100: { opacity: 1, transform: [{ translateX: 0 }], easing: easeOut },
  })
    .duration(STANDARD_MS)
    .reduceMotion(ReduceMotion.System);
}

/** Smooth, non-bouncy re-layout when a list item is removed. */
export const listLayout = LinearTransition.duration(200)
  .easing(easeOut)
  .reduceMotion(ReduceMotion.System);

interface PressableScaleProps extends Omit<PressableProps, 'style'> {
  /** How far the element shrinks while pressed. */
  scaleTo?: number;
  /** No click: list rows, and buttons that already have their own sound. */
  silent?: boolean;
  style?: StyleProp<ViewStyle>;
  children?: React.ReactNode;
}

/**
 * Pressable with springy scale feedback and the button click — the app-wide
 * replacement for opacity-only pressed states.
 */
export function PressableScale({
  scaleTo = 0.97,
  silent = false,
  style,
  onPressIn,
  onPressOut,
  disabled,
  children,
  ...rest
}: PressableScaleProps) {
  const scale = useSharedValue(1);
  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return (
    <AnimatedPressableBase
      {...rest}
      disabled={disabled}
      onPressIn={(event) => {
        // Writing shared values inside event handlers is Reanimated's
        // documented pattern; the React Compiler lint can't see that.
        // eslint-disable-next-line react-hooks/immutability
        scale.value = withTiming(scaleTo, { duration: 120, easing: easeOut, reduceMotion: ReduceMotion.System });
        if (!silent) feedback.press();
        onPressIn?.(event);
      }}
      onPressOut={(event) => {
        // eslint-disable-next-line react-hooks/immutability
        scale.value = withTiming(1, { duration: 200, easing: easeOut, reduceMotion: ReduceMotion.System });
        onPressOut?.(event);
      }}
      style={[animatedStyle, style, disabled ? { opacity: 0.45 } : null]}
    >
      {children}
    </AnimatedPressableBase>
  );
}

interface PulsingDotProps {
  color: string;
  size?: number;
  /** Full pulse cycle in ms. */
  duration?: number;
  style?: StyleProp<ViewStyle>;
}

/**
 * Status dot for live states (Recording, Available, unread). Kept static:
 * colour alone carries the state, without constant motion.
 */
export function PulsingDot({ color, size = 8, style }: PulsingDotProps) {
  return (
    <View
      style={[
        { width: size, height: size, borderRadius: size / 2, backgroundColor: color },
        style,
      ]}
    />
  );
}

/** Caps stagger delays so long lists never feel sluggish. */
export function staggerDelay(index: number, step = 55, max = 440): number {
  return Math.min(index * step, max);
}

/**
 * Error shake: the field moves 8 px left/right twice (Fix list §9).
 * Returns an animated style and a trigger.
 */
export function useShake() {
  const x = useSharedValue(0);
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  const shake = () => {
    const step = { duration: 50, easing: easeOut, reduceMotion: ReduceMotion.System };
    // eslint-disable-next-line react-hooks/immutability
    x.value = withSequence(
      withTiming(-8, step),
      withTiming(8, step),
      withTiming(-8, step),
      withTiming(8, step),
      withTiming(0, step),
    );
  };
  return { style, shake };
}

/** Active tab icon: scales 1.0 → 1.1 → 1.0. */
export function usePop() {
  const scale = useSharedValue(1);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const pop = () => {
    // eslint-disable-next-line react-hooks/immutability
    scale.value = withSequence(
      withTiming(1.1, { duration: 110, easing: easeOut, reduceMotion: ReduceMotion.System }),
      withTiming(1, { duration: 150, easing: easeOut, reduceMotion: ReduceMotion.System }),
    );
  };
  return { style, pop };
}

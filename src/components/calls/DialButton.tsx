import { Phone } from 'lucide-react-native';
import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  interpolateColor,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { ACCENT, colors, layout } from '../../theme';
import { PressableScale } from '../ui/motion';

export type DialState = 'idle' | 'ringing' | 'answered';

interface DialButtonProps {
  state: DialState;
  disabled?: boolean;
  onPress: () => void;
}

const SIZE = layout.dialBtn;
const easeOut = Easing.bezier(0.22, 1, 0.36, 1);

/**
 * Keypad dial button: AI Blue, with an AI Blue pulse ring while the call
 * rings; fades to Mint when the call is answered (the success haptic comes
 * from the call store). Reduce Motion: no pulse, instant colour change.
 */
export function DialButton({ state, disabled = false, onPress }: DialButtonProps) {
  const reduceMotion = useReducedMotion();
  const answered = useSharedValue(state === 'answered' ? 1 : 0);
  const ring = useSharedValue(0);

  useEffect(() => {
    answered.value = withTiming(state === 'answered' ? 1 : 0, {
      duration: 300,
      easing: easeOut,
      reduceMotion: ReduceMotion.System,
    });
    ring.value =
      state === 'ringing' && !reduceMotion
        ? withRepeat(withTiming(1, { duration: 1200, easing: Easing.out(Easing.quad) }), -1)
        : withTiming(0, { duration: 200 });
  }, [state, reduceMotion, answered, ring]);

  const fill = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(answered.value, [0, 1], [ACCENT.aiBlue, ACCENT.mint]),
  }));
  const pulse = useAnimatedStyle(() => ({
    opacity: ring.value === 0 ? 0 : 0.35 * (1 - ring.value),
    transform: [{ scale: 1 + ring.value * 0.6 }],
  }));

  return (
    <View style={styles.wrap}>
      <Animated.View pointerEvents="none" style={[styles.pulse, pulse]} />
      <PressableScale
        silent // own dial tone
        accessibilityRole="button"
        accessibilityLabel={state === 'idle' ? 'Call' : state === 'ringing' ? 'Calling' : 'Connected'}
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={onPress}
        scaleTo={0.95}
      >
        <Animated.View style={[styles.button, fill]}>
          <Phone size={28} color={colors.onAccent} fill={colors.onAccent} />
        </Animated.View>
      </PressableScale>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    width: SIZE,
    height: SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pulse: {
    position: 'absolute',
    width: SIZE,
    height: SIZE,
    borderRadius: SIZE / 2,
    backgroundColor: ACCENT.aiBlue,
  },
  button: {
    width: SIZE,
    height: SIZE,
    borderRadius: SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

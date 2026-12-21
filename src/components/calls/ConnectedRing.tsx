import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedProps,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';
import { ACCENT } from '../../theme';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const STROKE = 4;
const GAP = 4;
const easeOut = Easing.bezier(0.22, 1, 0.36, 1);

interface ConnectedRingProps {
  /** Avatar diameter; the ring sits just outside it. */
  size: number;
  connected: boolean;
  children: React.ReactNode;
}

/**
 * In Call: a Mint ring draws in round the avatar when the call connects
 * (300 ms ease-out). Reduce Motion: the ring simply appears.
 */
export function ConnectedRing({ size, connected, children }: ConnectedRingProps) {
  const outer = size + (STROKE + GAP) * 2;
  const r = (outer - STROKE) / 2;
  const circumference = 2 * Math.PI * r;
  const progress = useSharedValue(connected ? 1 : 0);

  useEffect(() => {
    progress.value = withTiming(connected ? 1 : 0, {
      duration: connected ? 300 : 200,
      easing: easeOut,
      reduceMotion: ReduceMotion.System,
    });
  }, [connected, progress]);

  const ringProps = useAnimatedProps(() => ({
    strokeDashoffset: circumference * (1 - progress.value),
  }));

  return (
    <View style={[styles.wrap, { width: outer, height: outer }]}>
      <Svg width={outer} height={outer} style={StyleSheet.absoluteFill}>
        <AnimatedCircle
          cx={outer / 2}
          cy={outer / 2}
          r={r}
          stroke={ACCENT.mint}
          strokeWidth={STROKE}
          strokeLinecap="round"
          fill="none"
          strokeDasharray={`${circumference} ${circumference}`}
          animatedProps={ringProps}
          // Start drawing from 12 o'clock.
          transform={`rotate(-90 ${outer / 2} ${outer / 2})`}
        />
      </Svg>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});

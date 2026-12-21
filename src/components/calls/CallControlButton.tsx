import React from 'react';
import { StyleSheet, View } from 'react-native';
import { colors, spacing } from '../../theme';
import { AppText } from '../ui/AppText';
import { PressableScale } from '../ui/motion';

interface CallControlButtonProps {
  icon: React.ReactNode;
  label: string;
  onPress: () => void;
  active?: boolean;
}

/** Light circular in-call control (Mute, Keypad, Speaker, Hold, Transfer, Note). */
export function CallControlButton({ icon, label, onPress, active = false }: CallControlButtonProps) {
  return (
    <View style={styles.wrapper}>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ selected: active }}
        onPress={onPress}
        scaleTo={0.85}
        style={[styles.circle, active && styles.circleActive]}
      >
        {React.isValidElement<{ color?: string }>(icon)
          ? React.cloneElement(icon, { color: active ? colors.onAccent : colors.textPrimary })
          : icon}
      </PressableScale>
      <AppText variant="supporting" color={colors.textPrimary}>
        {label}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    alignItems: 'center',
    gap: spacing.sm,
    width: 84,
  },
  circle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: colors.lightGrey,
    alignItems: 'center',
    justifyContent: 'center',
  },
  circleActive: {
    // Active (muted, speaker on, on hold): AI Blue, icon stays white.
    backgroundColor: colors.aiBlue,
  },
});

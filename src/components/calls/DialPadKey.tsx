import React, { useRef, useState } from 'react';
import { feedback } from '../../services/feedback';
import { StyleSheet } from 'react-native';
import { colors, fontFamily } from '../../theme';
import { AppText } from '../ui/AppText';
import { PressableScale } from '../ui/motion';

interface DialPadKeyProps {
  digit: string;
  letters?: string;
  onPress: (digit: string) => void;
  onLongPress?: (digit: string) => void;
  size?: number;
  /** In-call keypad: haptic only, no UI tone. */
  inCall?: boolean;
}

export function DialPadKey({
  digit,
  letters,
  onPress,
  onLongPress,
  size = 72,
  inCall = false,
}: DialPadKeyProps) {
  const [pressed, setPressed] = useState(false);
  // The digit goes in on touch, not on release. A key with a long press waits
  // for release; a screen reader sends onPress only.
  const sentOnTouch = useRef(false);
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={letters ? `${digit}, ${letters}` : digit}
      onPressIn={() => {
        setPressed(true);
        if (!onLongPress) {
          sentOnTouch.current = true;
          onPress(digit);
        }
        feedback.key(inCall);
      }}
      onPressOut={() => setPressed(false)}
      onPress={() => {
        if (!sentOnTouch.current) onPress(digit);
        sentOnTouch.current = false;
      }}
      onLongPress={onLongPress ? () => onLongPress(digit) : undefined}
      // Key darkens and shrinks to 0.95 while pressed (Fix list §9).
      scaleTo={0.95}
      style={[
        styles.key,
        { width: size, height: size, borderRadius: size / 2 },
        pressed && (inCall ? styles.keyPressedDark : styles.keyPressed),
      ]}
    >
      <AppText style={styles.digit}>{digit}</AppText>
      {letters ? (
        <AppText style={styles.letters} color={colors.black}>
          {letters}
        </AppText>
      ) : null}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  key: {
    backgroundColor: colors.lightGrey,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyPressed: {
    backgroundColor: colors.line,
  },
  keyPressedDark: {
    opacity: 0.7,
  },
  digit: {
    fontFamily: fontFamily.semibold,
    fontSize: 28,
    lineHeight: 34,
    color: colors.textPrimary,
  },
  letters: {
    fontFamily: fontFamily.bold,
    fontSize: 9.5,
    lineHeight: 12,
    letterSpacing: 1.2,
  },
});

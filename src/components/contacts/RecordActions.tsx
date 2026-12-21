import { Mail, MessageCircle, MessageSquare, Phone } from 'lucide-react-native';
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { feedback } from '../../services/feedback';
import { ACCENT, colors, fontFamily, radius, spacing } from '../../theme';
import { AppText } from '../ui/AppText';
import { PressableScale } from '../ui/motion';

interface RecordActionsProps {
  onCall: () => void;
  onWhatsApp: () => void;
  onSms: () => void;
  onEmail: () => void;
}

type Icon = React.ComponentType<{ size?: number; color?: string }>;

/** Record: Call and WhatsApp Mint, SMS and Email AI Blue; white icon and text. */
export function RecordActions({ onCall, onWhatsApp, onSms, onEmail }: RecordActionsProps) {
  const actions: { label: string; Icon: Icon; colour: string; onPress: () => void }[] = [
    { label: 'Call', Icon: Phone, colour: ACCENT.mint, onPress: onCall },
    { label: 'WhatsApp', Icon: MessageCircle, colour: ACCENT.mint, onPress: onWhatsApp },
    { label: 'SMS', Icon: MessageSquare, colour: ACCENT.aiBlue, onPress: onSms },
    { label: 'Email', Icon: Mail, colour: ACCENT.aiBlue, onPress: onEmail },
  ];
  return (
    <View style={styles.row}>
      {actions.map(({ label, Icon, colour, onPress }) => (
        <PressableScale
          key={label}
          accessibilityRole="button"
          accessibilityLabel={label}
          onPressIn={() => feedback.refreshed()}
          onPress={onPress}
          scaleTo={0.95}
          style={[styles.button, { backgroundColor: colour }]}
        >
          <Icon size={22} color={colors.onAccent} />
          <AppText style={styles.label} color={colors.onAccent} numberOfLines={1} adjustsFontSizeToFit>
            {label}
          </AppText>
        </PressableScale>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.lg,
  },
  button: {
    flex: 1,
    borderRadius: radius.md,
    paddingTop: 10,
    paddingBottom: 8,
    paddingHorizontal: 4,
    alignItems: 'center',
    gap: 2,
  },
  label: {
    fontFamily: fontFamily.bold,
    fontSize: 12,
    lineHeight: 16,
  },
});

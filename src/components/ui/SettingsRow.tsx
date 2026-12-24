import { ChevronRight } from 'lucide-react-native';
import React from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { feedback } from '../../services/feedback';
import { colors, fontFamily, spacing } from '../../theme';
import { AppText } from './AppText';
import { PressableScale } from './motion';
import { SlimSwitch } from './SlimSwitch';

interface SettingsRowProps {
  title: string;
  /** Small second line, only where the user needs it (e.g. call charges). */
  note?: string;
  /** Current value, shown on the right. */
  value?: string;
  /** Opens something: shows a chevron. */
  onPress?: () => void;
  /** Switch on the right. */
  on?: boolean;
  onToggle?: () => void;
  /** The switch shows its value but cannot be changed, e.g. while saving. */
  disabled?: boolean;
  /** Value not known yet: a spinner instead of a switch or value. */
  loading?: boolean;
  right?: React.ReactNode;
  /** Line above the row; off for the first row of a group. */
  divider?: boolean;
  accessibilityLabel?: string;
}

/** One settings line: title left, value / switch / chevron right. All rows the same height. */
export function SettingsRow({
  title,
  note,
  value,
  onPress,
  on,
  onToggle,
  disabled = false,
  loading = false,
  right,
  divider = true,
  accessibilityLabel,
}: SettingsRowProps) {
  const content = (
    <>
      <View style={styles.texts}>
        <AppText style={styles.title} numberOfLines={1}>
          {title}
        </AppText>
        {note ? <AppText style={styles.note}>{note}</AppText> : null}
      </View>
      {value ? (
        <AppText style={styles.value} numberOfLines={1}>
          {value}
        </AppText>
      ) : null}
      {right}
      {loading ? (
        <ActivityIndicator size="small" color={colors.textMuted} accessibilityLabel={`Loading ${title}`} />
      ) : null}
      {onToggle && !loading ? (
        <SlimSwitch
          accessibilityLabel={accessibilityLabel ?? title}
          value={Boolean(on)}
          disabled={disabled}
          onToggle={() => {
            feedback.press();
            onToggle();
          }}
        />
      ) : null}
      {onPress ? <ChevronRight size={18} color={colors.textPrimary} /> : null}
    </>
  );
  const style = [styles.row, divider && styles.divider];
  if (!onPress) return <View style={style}>{content}</View>;
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? (value ? `${title}, ${value}` : title)}
      onPress={onPress}
      scaleTo={0.99}
      style={style}
    >
      {content}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: 42,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: 4,
  },
  divider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.divider,
  },
  texts: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    fontFamily: fontFamily.semibold,
    fontSize: 15,
    lineHeight: 20,
  },
  note: {
    fontFamily: fontFamily.medium,
    fontSize: 12,
    lineHeight: 16,
  },
  value: {
    fontFamily: fontFamily.medium,
    fontSize: 14,
    lineHeight: 20,
  },
});

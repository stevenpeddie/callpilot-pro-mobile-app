import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { feedback } from '../../services/feedback';
import { colors, spacing } from '../../theme';
import { AppText } from './AppText';

interface SectionHeaderProps {
  title: string;
  /** Optional trailing text action (e.g. "Sync ATS"). */
  actionLabel?: string;
  onAction?: () => void;
}

/** Section label, shown as written: Documents, Calls, Appearance… */
export function SectionHeader({ title, actionLabel, onAction }: SectionHeaderProps) {
  return (
    <View style={styles.row}>
      <AppText
        variant="sectionTitle"
        color={colors.textSecondary}
      >
        {title}
      </AppText>
      {actionLabel && onAction ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={actionLabel}
          onPressIn={feedback.press}
          onPress={onAction}
          hitSlop={8}
          style={({ pressed }) => pressed && styles.pressed}
        >
          <AppText variant="caption" color={colors.secondary}>
            {actionLabel}
          </AppText>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.lg,
    marginBottom: 6,
  },
  pressed: {
    opacity: 0.6,
  },
});

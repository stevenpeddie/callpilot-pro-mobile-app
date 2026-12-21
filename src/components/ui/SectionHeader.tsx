import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { colors, spacing } from '../../theme';
import { AppText } from './AppText';

interface SectionHeaderProps {
  title: string;
  /** Shows the title as written instead of in capitals (Settings). */
  titleCase?: boolean;
  /** Optional trailing text action (e.g. "Sync ATS"). */
  actionLabel?: string;
  onAction?: () => void;
}

/** Section label, uppercase unless titleCase: FAVOURITES, ATS STATUS, DOCUMENTS, ACTIVITY… */
export function SectionHeader({ title, titleCase = false, actionLabel, onAction }: SectionHeaderProps) {
  return (
    <View style={styles.row}>
      <AppText
        variant="sectionTitle"
        color={colors.textSecondary}
        style={titleCase && styles.titleCase}
      >
        {title}
      </AppText>
      {actionLabel && onAction ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={actionLabel}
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
    marginTop: spacing.xl,
    marginBottom: spacing.sm,
  },
  titleCase: {
    textTransform: 'none',
    letterSpacing: 0,
    fontSize: 14,
    lineHeight: 18,
  },
  pressed: {
    opacity: 0.6,
  },
});

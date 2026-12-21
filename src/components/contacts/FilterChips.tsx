import React from 'react';
import { StyleSheet, View } from 'react-native';
import { feedback } from '../../services/feedback';
import { ACCENT, colors, fontFamily, layout } from '../../theme';
import type { ContactCategory } from '../../types';
import { AppText } from '../ui/AppText';
import { PressableScale } from '../ui/motion';

export type ContactsFilter = 'all' | ContactCategory;

const CHIPS: { key: ContactsFilter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'candidate', label: 'Candidates' },
  { key: 'client', label: 'Clients' },
  { key: 'supplier', label: 'Suppliers' },
  { key: 'staff', label: 'Staff' },
];

interface FilterChipsProps {
  value: ContactsFilter;
  onChange: (value: ContactsFilter) => void;
}

/** All five chips fixed on one row; selected is AI Blue with white text. */
export function FilterChips({ value, onChange }: FilterChipsProps) {
  return (
    <View style={styles.row} accessibilityRole="tablist">
      {CHIPS.map((chip) => {
        const active = chip.key === value;
        return (
          <PressableScale
            key={chip.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => {
              if (active) return;
              feedback.refreshed();
              onChange(chip.key);
            }}
            scaleTo={0.95}
            style={[styles.chip, active && styles.chipActive]}
          >
            <AppText
              style={styles.label}
              color={active ? colors.onAccent : colors.textPrimary}
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {chip.label}
            </AppText>
          </PressableScale>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 6,
    paddingHorizontal: layout.pad,
    paddingTop: layout.headerTop,
  },
  chip: {
    flexShrink: 1,
    height: layout.chipH,
    paddingHorizontal: 9,
    borderRadius: layout.chipH / 2,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipActive: {
    backgroundColor: ACCENT.aiBlue,
    borderColor: ACCENT.aiBlue,
  },
  label: {
    fontFamily: fontFamily.bold,
    fontSize: layout.chipFont,
  },
});

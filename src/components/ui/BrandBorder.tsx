import React from 'react';
import { StyleSheet, View } from 'react-native';
import { ACCENT } from '../../theme';

const BRAND_COLOURS = [ACCENT.aiBlue, ACCENT.red, ACCENT.amber, ACCENT.mint];

/** Thin corporate border: AI Blue, red, amber and mint in equal parts. */
export function BrandBorder() {
  return (
    <View style={styles.row} accessible={false}>
      {BRAND_COLOURS.map((colour) => (
        <View key={colour} style={[styles.part, { backgroundColor: colour }]} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    height: 3,
  },
  part: {
    flex: 1,
  },
});

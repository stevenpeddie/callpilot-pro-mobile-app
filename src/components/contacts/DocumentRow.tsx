import { ChevronRight, FileText } from 'lucide-react-native';
import React from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { colors, spacing } from '../../theme';
import type { ATSDocument } from '../../types';
import { documentLine } from '../../utils/contactDisplay';
import { AppText } from '../ui/AppText';
import { PressableScale } from '../ui/motion';

interface DocumentRowProps {
  document: ATSDocument;
  opening?: boolean;
  onPress: () => void;
}

/** Record > Documents: every row opens the file; expiry or received date and channel underneath. */
export function DocumentRow({ document, opening = false, onPress }: DocumentRowProps) {
  const line = documentLine(document);
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={`Open ${document.name}, ${line.text}`}
      onPress={onPress}
      disabled={opening}
      scaleTo={0.98}
      style={styles.row}
    >
      <FileText size={20} color={colors.textPrimary} />
      <View style={styles.texts}>
        <AppText variant="cardTitle" numberOfLines={1}>
          {document.name}
        </AppText>
        <View style={styles.lineRow}>
          {line.dot ? <View style={[styles.dot, { backgroundColor: line.dot }]} /> : null}
          <AppText variant="supporting" numberOfLines={1}>
            {line.text}
          </AppText>
        </View>
      </View>
      {opening ? (
        <ActivityIndicator size="small" color={colors.textMuted} />
      ) : (
        <ChevronRight size={18} color={colors.textMuted} />
      )}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  texts: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  lineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
});

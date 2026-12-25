import { useFocusEffect } from 'expo-router';
import { Trash2 } from 'lucide-react-native';
import React, { useCallback, useState } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { businessNumbersService, type BusinessNumber } from '../../services/businessNumbersService';
import { ACCENT, colors, radius, spacing } from '../../theme';
import { formatPhone } from '../../utils/formatPhone';
import { AppText } from '../ui/AppText';
import { Card } from '../ui/Card';
import { ConfirmationModal } from '../ui/ConfirmationModal';
import { SectionHeader } from '../ui/SectionHeader';
import { SettingsRow } from '../ui/SettingsRow';

/** Owner only: the business's numbers, each with a bin. Nothing shows for anyone else. */
export function BusinessNumbersSetting() {
  const [numbers, setNumbers] = useState<BusinessNumber[] | null>(null);
  const [removing, setRemoving] = useState<BusinessNumber | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(
    () => businessNumbersService.list().then(setNumbers).catch(() => undefined),
    [],
  );
  useFocusEffect(useCallback(() => void load(), [load]));

  const remove = async () => {
    if (!removing || busy) return;
    setBusy(true);
    setError('');
    try {
      await businessNumbersService.remove(removing);
      await load();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Not deleted. Try again.');
    } finally {
      setBusy(false);
      setRemoving(null);
    }
  };

  if (!numbers?.length) return null;
  return (
    <>
      <SectionHeader title="Business Numbers" />
      <Card padded={false} style={styles.group}>
        {numbers.map((row, index) => (
          <SettingsRow
            key={row.uid}
            title={formatPhone(row.number)}
            note={row.isMain ? 'Main number' : row.label || undefined}
            divider={index > 0}
            right={
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Delete ${formatPhone(row.number)}`}
                hitSlop={8}
                onPress={() => {
                  setError('');
                  setRemoving(row);
                }}
                style={styles.bin}
              >
                <Trash2 size={18} color={ACCENT.red} />
              </Pressable>
            }
          />
        ))}
      </Card>
      {error ? (
        <AppText variant="supporting" accessibilityLiveRegion="polite" style={styles.error}>
          {error}
        </AppText>
      ) : null}
      <ConfirmationModal
        visible={removing !== null}
        title={removing ? `Delete ${formatPhone(removing.number)}?` : ''}
        message="CallPilot will stop answering calls to this number. Past calls are kept."
        confirmLabel="Delete"
        destructive
        loading={busy}
        onConfirm={() => void remove()}
        onCancel={() => setRemoving(null)}
      />
    </>
  );
}

const styles = StyleSheet.create({
  group: { borderRadius: radius.lg, overflow: 'hidden', backgroundColor: colors.lightGrey },
  bin: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  error: { marginTop: spacing.sm },
});

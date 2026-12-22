import { useQuery } from '@tanstack/react-query';
import React, { useState } from 'react';
import { KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { callService, type TransferTarget } from '../../services/callService';
import { colors, fontFamily, radius, spacing } from '../../theme';
import { formatUk, transferNumber } from '../../utils/formatPhone';
import { AppButton } from '../ui/AppButton';
import { AppText } from '../ui/AppText';
import { Avatar } from '../ui/Avatar';

interface TransferSheetProps {
  visible: boolean;
  onClose: () => void;
  /** Called only once the server has accepted the transfer. */
  onTransferred: (name: string) => void;
}

/** Transfer the current call to a colleague or an outside number, as on the web dashboard. */
export function TransferSheet({ visible, onClose, onTransferred }: TransferSheetProps) {
  const insets = useSafeAreaInsets();
  const [number, setNumber] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const colleagues = useQuery({
    queryKey: ['call-colleagues'],
    queryFn: () => callService.getColleagues(),
    enabled: visible,
    retry: 1,
  });

  const close = () => {
    if (busy) return;
    setError(null);
    onClose();
  };

  const transfer = async (target: TransferTarget, name: string) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await callService.transfer(target);
      setNumber('');
      onTransferred(name);
    } catch (e) {
      // The call stays connected, so the user can try someone else.
      setError(e instanceof Error && e.message ? e.message : 'Transfer failed. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const transferToNumber = () => {
    const clean = transferNumber(number);
    if (!clean) {
      setError('Enter a valid phone number.');
      return;
    }
    void transfer({ number: clean }, formatUk(clean));
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={close}>
      <KeyboardAvoidingView style={styles.backdrop} behavior="padding">
        <View style={[styles.sheet, { paddingBottom: insets.bottom + spacing.xl }]}>
          <AppText variant="cardTitle">Transfer Call</AppText>

          <ScrollView style={styles.list} keyboardShouldPersistTaps="handled">
            {colleagues.isPending ? (
              <AppText variant="supporting" color={colors.textSecondary}>Loading colleagues…</AppText>
            ) : colleagues.isError ? (
              <Pressable accessibilityRole="button" onPress={() => void colleagues.refetch()} style={styles.row}>
                <AppText variant="supporting" color={colors.textSecondary}>
                  Couldn’t load colleagues. Tap to retry.
                </AppText>
              </Pressable>
            ) : colleagues.data.length === 0 ? (
              <AppText variant="supporting" color={colors.textSecondary}>No colleagues available.</AppText>
            ) : (
              colleagues.data.map((c) => (
                <Pressable
                  key={c.uid}
                  accessibilityRole="button"
                  accessibilityLabel={`Transfer to ${c.name}`}
                  disabled={busy}
                  onPress={() => void transfer({ extension_uid: c.uid }, c.name)}
                  style={({ pressed }) => [styles.row, (pressed || busy) && styles.dimmed]}
                >
                  <Avatar name={c.name} size={40} />
                  <View style={styles.rowTexts}>
                    <AppText variant="bodyMedium" numberOfLines={1}>{c.name}</AppText>
                    {c.extension ? (
                      <AppText variant="supporting" color={colors.textSecondary}>Ext. {c.extension}</AppText>
                    ) : null}
                  </View>
                </Pressable>
              ))
            )}
          </ScrollView>

          <View style={styles.numberRow}>
            <TextInput
              value={number}
              onChangeText={(value) => {
                setNumber(value);
                setError(null);
              }}
              placeholder="Outside number"
              placeholderTextColor={colors.textMuted}
              keyboardType="phone-pad"
              editable={!busy}
              style={styles.input}
              accessibilityLabel="Outside number"
            />
            <AppButton
              label="Transfer"
              accessibilityLabel="Transfer to outside number"
              onPress={transferToNumber}
              disabled={!number.trim() || busy}
              loading={busy}
              compact
            />
          </View>

          {error ? (
            <View accessibilityLiveRegion="polite">
              <AppText variant="supporting" color={colors.redText}>{error}</AppText>
            </View>
          ) : null}
          <AppButton label="Cancel" onPress={close} disabled={busy} variant="secondary" fullWidth />
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  sheet: {
    alignSelf: 'center',
    width: '100%',
    maxWidth: 430,
    maxHeight: '85%',
    backgroundColor: colors.background,
    borderTopLeftRadius: radius.xxl,
    borderTopRightRadius: radius.xxl,
    padding: spacing.xxl,
    gap: spacing.lg,
  },
  list: { flexGrow: 0, flexShrink: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm, minHeight: 44 },
  rowTexts: { flex: 1 },
  dimmed: { opacity: 0.6 },
  numberRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  input: {
    flex: 1,
    minWidth: 0,
    height: 48,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.lg,
    fontFamily: fontFamily.regular,
    fontSize: 16,
    color: colors.textPrimary,
  },
});

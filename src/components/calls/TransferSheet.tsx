import { useQuery } from '@tanstack/react-query';
import React, { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useCallTransfer } from '../../hooks/useCallTransfer';
import { callService, type TransferTarget } from '../../services/callService';
import type { TransferMode } from '../../services/callTransferService';
import { colors, fontFamily, radius, spacing } from '../../theme';
import { formatUk, transferNumber } from '../../utils/formatPhone';
import { AppButton } from '../ui/AppButton';
import { AppText } from '../ui/AppText';
import { Avatar } from '../ui/Avatar';

interface TransferSheetProps {
  visible: boolean;
  phoneNumber: string;
  connected: boolean;
  onClose: () => void;
  /** A dial command is not success; notify only after the server confirms completion. */
  onTransferred: (name: string) => void;
}

export function TransferSheet({ visible, phoneNumber, connected, onClose, onTransferred }: TransferSheetProps) {
  const insets = useSafeAreaInsets();
  const transfer = useCallTransfer(phoneNumber);
  const [number, setNumber] = useState('');
  const [mode, setMode] = useState<TransferMode>('blind');
  const [destination, setDestination] = useState<{ target: TransferTarget; name: string } | null>(null);
  const [inputError, setInputError] = useState('');
  const notified = useRef<string | null>(null);
  const { session, busy, needsRecovery } = transfer;
  const choosing = !session && !needsRecovery;
  const colleagues = useQuery({ queryKey: ['call-colleagues'], queryFn: () => callService.getColleagues(), enabled: visible && choosing, retry: 1 });

  useEffect(() => {
    if (session?.status === 'completed' && notified.current !== session.uid) {
      notified.current = session.uid;
      onTransferred(session.target);
    }
  }, [session, onTransferred]);


  const selectNumber = () => {
    let clean = transferNumber(number);
    if (clean.startsWith('00')) clean = `+${clean.slice(2)}`;
    else if (/^0\d{10}$/.test(clean)) clean = `+44${clean.slice(1)}`;
    if (!/^\+[1-9]\d{6,14}$/.test(clean)) { setInputError('Enter a full phone number including the country code, for example +44.'); return; }
    setDestination({ target: { number: clean }, name: formatUk(clean) });
    setInputError('');
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={() => { if (!busy) onClose(); }}>
      <KeyboardAvoidingView style={styles.backdrop} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <View style={[styles.sheet, { paddingBottom: insets.bottom + spacing.lg }]}>
          <AppText variant="cardTitle">Transfer call</AppText>
          <ScrollView style={styles.content} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.contentInner}>
            {choosing ? <>
              <AppText variant="supporting" color={colors.textSecondary}>Choose a colleague or an outside number. Your call stays connected until the destination answers.</AppText>
              <View style={styles.modes} accessibilityRole="tablist">
                {([['blind', 'Transfer directly'], ['consult', 'Speak first']] as const).map(([value, label]) => (
                  <Pressable key={value} accessibilityRole="tab" accessibilityState={{ selected: mode === value, disabled: busy }} disabled={busy} onPress={() => setMode(value)} style={[styles.mode, mode === value && styles.selected]}>
                    <AppText variant="supporting">{label}</AppText>
                  </Pressable>
                ))}
              </View>
              <AppText variant="bodyMedium">Colleagues</AppText>
              {colleagues.isPending ? <AppText variant="supporting">Loading colleagues…</AppText>
                : colleagues.isError ? <AppButton label="Retry loading colleagues" variant="secondary" compact onPress={() => void colleagues.refetch()} />
                : !colleagues.data?.length ? <AppText variant="supporting">No colleagues available. You can use an outside number.</AppText>
                : colleagues.data.map((colleague) => {
                  const selected = destination?.target && 'extension_uid' in destination.target && destination.target.extension_uid === colleague.uid;
                  return <Pressable key={colleague.uid} accessibilityRole="button" accessibilityLabel={`Select ${colleague.name} for transfer`} accessibilityState={{ selected: Boolean(selected), disabled: busy }} disabled={busy} onPress={() => { setDestination({ target: { extension_uid: colleague.uid }, name: colleague.name }); setInputError(''); }} style={[styles.row, selected && styles.selected]}>
                    <Avatar name={colleague.name} size={36} /><View style={styles.rowTexts}><AppText variant="bodyMedium">{colleague.name}</AppText>{colleague.extension ? <AppText variant="supporting">Ext. {colleague.extension}</AppText> : null}</View>
                    {selected ? <AppText variant="supporting">Selected</AppText> : null}
                  </Pressable>;
                })}
              <AppText variant="bodyMedium">Outside number</AppText>
              <TextInput value={number} onChangeText={(value) => { setNumber(value); setInputError(''); if (destination && 'number' in destination.target) setDestination(null); }} placeholder="+44…" placeholderTextColor={colors.textMuted} keyboardType="phone-pad" editable={!busy} style={styles.input} accessibilityLabel="Outside transfer number" />
              <AppButton label="Use this number" onPress={selectNumber} disabled={!number.trim() || busy} variant="secondary" compact />
              {destination ? <View style={styles.confirmation}><AppText variant="bodyMedium">{mode === 'consult' ? 'Speak first with' : 'Transfer to'} {destination.name}</AppText><AppButton label={mode === 'consult' ? 'Call destination first' : 'Start transfer'} onPress={() => void transfer.start(destination.target, mode)} disabled={!connected || busy} loading={busy} fullWidth /></View> : null}
              {!connected ? <AppText variant="supporting">Transfer becomes available when your call connects.</AppText> : null}
            </> : <>
              <AppText variant="bodyMedium">{session?.target || destination?.name || 'Transfer'}</AppText>
              <View accessibilityLiveRegion="polite"><AppText variant="supporting">{session?.detail || 'The transfer response was interrupted. Check the same request before choosing another destination.'}</AppText></View>
              {session?.can_complete ? <AppButton label="Complete transfer" onPress={() => void transfer.control('complete')} loading={busy} fullWidth /> : null}
              {session?.can_cancel ? <AppButton label="Return to caller" onPress={() => void transfer.control('cancel')} disabled={busy} variant="secondary" fullWidth /> : null}
              {needsRecovery || (session && !['completed', 'recalled', 'ended'].includes(session.status)) ? <AppButton label="Check transfer status" onPress={() => void transfer.recover()} disabled={busy} variant="secondary" compact /> : null}
              {session?.status === 'recalled' ? <AppButton label="Choose another destination" onPress={() => { transfer.reset(); setDestination(null); }} variant="secondary" fullWidth /> : null}
            </>}
            {inputError || transfer.error ? <View accessibilityRole="alert" accessibilityLiveRegion="polite"><AppText variant="supporting" color={colors.redText}>{inputError || transfer.error}</AppText></View> : null}
          </ScrollView>
          <AppButton label={session && !['completed', 'recalled', 'ended'].includes(session.status) ? 'Hide transfer status' : 'Close'} onPress={onClose} disabled={busy} variant="secondary" fullWidth />
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  sheet: { alignSelf: 'center', width: '100%', maxWidth: 430, maxHeight: '90%', backgroundColor: colors.background, borderTopLeftRadius: radius.xxl, borderTopRightRadius: radius.xxl, padding: spacing.lg, gap: spacing.md },
  content: { flexShrink: 1 }, contentInner: { gap: spacing.md, paddingBottom: spacing.sm },
  modes: { flexDirection: 'row', gap: spacing.sm },
  mode: { flex: 1, padding: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, alignItems: 'center' },
  selected: { backgroundColor: colors.aiBlueTint, borderColor: colors.aiBlue },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.sm, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, minHeight: 48 },
  rowTexts: { flex: 1 }, confirmation: { gap: spacing.md, paddingVertical: spacing.sm },
  input: { height: 48, backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, paddingHorizontal: spacing.lg, fontFamily: fontFamily.regular, fontSize: 16, color: colors.textPrimary },
});

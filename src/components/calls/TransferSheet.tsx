import { useQuery } from '@tanstack/react-query';
import React, { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useCallTransfer } from '../../hooks/useCallTransfer';
import { useMyUserId } from '../../hooks/useMyUserId';
import { callService, type TransferTarget } from '../../services/callService';
import type { TransferMode } from '../../services/callTransferService';
import { ACCENT, colors, fontFamily, isDarkAppearance, radius, spacing } from '../../theme';
import { formatUk, transferNumber } from '../../utils/formatPhone';
import { AppButton } from '../ui/AppButton';
import { AppText } from '../ui/AppText';
import { Avatar } from '../ui/Avatar';
import { PressableScale } from '../ui/motion';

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
  const [starting, setStarting] = useState('');
  const [inputError, setInputError] = useState('');
  const notified = useRef<string | null>(null);
  const { session, busy, needsRecovery } = transfer;
  const choosing = !session && !needsRecovery;
  const colleagues = useQuery({ queryKey: ['call-colleagues'], queryFn: () => callService.getColleagues(), enabled: visible && choosing, retry: 1, staleTime: 0 });
  const myUserId = useMyUserId();
  // Only people who are signed in: a transfer to anyone else could never be answered.
  const staff = (colleagues.data ?? []).filter((person) => person.live !== false && (myUserId === null || person.user_id !== myUserId));

  useEffect(() => {
    if (session?.status === 'completed' && notified.current !== session.uid) {
      notified.current = session.uid;
      onTransferred(session.target);
    }
  }, [session, onTransferred]);


  const outsideTarget = (): TransferTarget | null => {
    let clean = transferNumber(number);
    if (clean.startsWith('00')) clean = `+${clean.slice(2)}`;
    else if (/^0\d{10}$/.test(clean)) clean = `+44${clean.slice(1)}`;
    if (/^\+[1-9]\d{6,14}$/.test(clean)) return { number: clean };
    setInputError('Enter a full phone number.');
    return null;
  };

  const begin = (name: string, mode: TransferMode, target: TransferTarget | null) => {
    if (!target || busy || !connected) return;
    setInputError('');
    setStarting('number' in target ? formatUk(target.number) : name);
    void transfer.start(target, mode);
  };

  /** One tap: hand the call over, or speak to them first. */
  const actions = (name: string, target: () => TransferTarget | null) => (
    <View style={styles.actions}>
      <PressableScale accessibilityRole="button" accessibilityLabel={`Speak to ${name} first`} disabled={busy || !connected} onPress={() => begin(name, 'consult', target())} style={[styles.action, styles.speak, !connected && styles.off]}>
        <AppText style={styles.actionText}>Speak First</AppText>
      </PressableScale>
      <PressableScale accessibilityRole="button" accessibilityLabel={`Transfer to ${name}`} disabled={busy || !connected} onPress={() => begin(name, 'blind', target())} style={[styles.action, styles.transfer, !connected && styles.off]}>
        <AppText style={styles.actionText} color={colors.onAccent}>Transfer</AppText>
      </PressableScale>
    </View>
  );

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={() => { if (!busy) onClose(); }}>
      <KeyboardAvoidingView style={styles.backdrop} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <View style={[styles.sheet, { paddingBottom: insets.bottom + spacing.lg }]}>
          <AppText variant="cardTitle">Transfer To Staff</AppText>
          <ScrollView style={styles.content} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.contentInner}>
            {choosing ? <>
              {!connected ? <AppText variant="supporting">Ready when your call connects.</AppText> : null}
              {colleagues.isPending ? <AppText variant="supporting">Loading staff…</AppText>
                : colleagues.isError ? <AppButton label="Reload Staff" variant="secondary" compact onPress={() => void colleagues.refetch()} />
                : staff.length === 0 ? <AppText variant="supporting">No staff are live right now.</AppText>
                : <View style={styles.panel}>
                  {staff.map((colleague, index) => (
                    <View key={colleague.uid} style={[styles.row, index > 0 && styles.divider]}>
                      <Avatar name={colleague.name} size={38} />
                      <View style={styles.rowTexts}>
                        <AppText variant="bodyMedium" numberOfLines={1}>{colleague.name}</AppText>
                        <View style={styles.meta}>
                          {typeof colleague.available === 'boolean' ? <View style={[styles.dot, { backgroundColor: colleague.available ? ACCENT.mint : ACCENT.red }]} /> : null}
                          <AppText variant="supporting" numberOfLines={1}>
                            {typeof colleague.available === 'boolean' ? (colleague.available ? 'Live' : 'Busy') : colleague.extension ? `Ext. ${colleague.extension}` : ''}
                          </AppText>
                        </View>
                      </View>
                      {actions(colleague.name, () => ({ extension_uid: colleague.uid }))}
                    </View>
                  ))}
                </View>}
              <AppText variant="bodyMedium">Outside Number</AppText>
              <View style={[styles.panel, styles.row]}>
                <TextInput value={number} onChangeText={(value) => { setNumber(value); setInputError(''); }} placeholder="Phone number" placeholderTextColor={colors.textMuted} keyboardType="phone-pad" editable={!busy} style={styles.input} accessibilityLabel="Outside transfer number" />
                {actions('outside number', outsideTarget)}
              </View>
            </> : <>
              <AppText variant="bodyMedium">{session?.target || starting || 'Transfer'}</AppText>
              <View accessibilityLiveRegion="polite"><AppText variant="supporting">{session?.detail || 'The transfer response was interrupted. Check the same request before choosing another destination.'}</AppText></View>
              {session?.can_complete ? <AppButton label="Complete Transfer" onPress={() => void transfer.control('complete')} loading={busy} fullWidth /> : null}
              {session?.can_cancel ? <AppButton label="Return To Caller" onPress={() => void transfer.control('cancel')} disabled={busy} variant="secondary" fullWidth /> : null}
              {needsRecovery || (session && !['completed', 'recalled', 'ended'].includes(session.status)) ? <AppButton label="Check Status" onPress={() => void transfer.recover()} disabled={busy} variant="secondary" compact /> : null}
              {session?.status === 'recalled' ? <AppButton label="Choose Someone Else" onPress={() => { transfer.reset(); setStarting(''); }} variant="secondary" fullWidth /> : null}
            </>}
            {inputError || transfer.error ? <View accessibilityRole="alert" accessibilityLiveRegion="polite"><AppText variant="supporting" color={colors.redText}>{inputError || transfer.error}</AppText></View> : null}
          </ScrollView>
          <AppButton label={session && !['completed', 'recalled', 'ended'].includes(session.status) ? 'Hide' : 'Close'} onPress={onClose} disabled={busy} variant="secondary" fullWidth />
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  sheet: { alignSelf: 'center', width: '100%', maxWidth: 430, maxHeight: '90%', backgroundColor: isDarkAppearance ? '#121212' : colors.background, borderTopLeftRadius: radius.xxl, borderTopRightRadius: radius.xxl, padding: spacing.lg, gap: spacing.md },
  content: { flexShrink: 1 }, contentInner: { gap: spacing.md, paddingBottom: spacing.sm },
  panel: { borderRadius: radius.lg, backgroundColor: colors.lightGrey },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.md, minHeight: 60 },
  divider: { borderTopWidth: 1, borderTopColor: colors.border },
  rowTexts: { flex: 1 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  actions: { flexDirection: 'row', gap: 6 },
  action: { height: 36, paddingHorizontal: 10, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  speak: { borderWidth: 1, borderColor: colors.black },
  transfer: { backgroundColor: ACCENT.aiBlue },
  off: { opacity: 0.4 },
  actionText: { fontFamily: fontFamily.bold, fontSize: 12.5, lineHeight: 17 },
  input: { flex: 1, minWidth: 0, height: 48, fontFamily: fontFamily.regular, fontSize: 16, color: colors.textPrimary },
});

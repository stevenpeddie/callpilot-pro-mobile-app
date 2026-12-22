import { Delete } from 'lucide-react-native';
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { DialButton, DialState } from '../components/calls/DialButton';
import { DialPad } from '../components/calls/DialPad';
import { StandaloneTabBar } from '../components/layout/BottomTabBar';
import { ScreenContainer } from '../components/layout/ScreenContainer';
import { ScreenHeader } from '../components/layout/ScreenHeader';
import { AppText } from '../components/ui/AppText';
import { PulsingDot } from '../components/ui/motion';
import { BUSINESS_NUMBER } from '../data/constants';
import { useCommunications } from '../hooks/useCommunications';
import { useContacts } from '../hooks/useContacts';
import { findContactByPhone } from '../utils/contactLookup';
import { useAuthStore } from '../store/authStore';
import { useCallStore } from '../store/callStore';
import { ACCENT, colors, fontFamily, spacing } from '../theme';
import { contactCategoryLabel } from '../types';
import { formatUk, isDiallable } from '../utils/formatPhone';
import { formatDuration } from '../utils/formatTime';
import { lineStatusText } from '../utils/lineStatus';
import { feedback } from '../services/feedback';
import { ConnectionStatusBar } from '../components/calls/ConnectionStatusBar';
import { useConnectionKind } from '../hooks/useConnectionStatus';

export default function KeypadScreen() {
  // Falls back to the shared constant so the card never shows an empty number.
  const businessNumber = useAuthStore((s) => s.user?.businessNumber) ?? BUSINESS_NUMBER;
  const dialedNumber = useCallStore((s) => s.dialedNumber);
  const appendDigit = useCallStore((s) => s.appendDigit);
  const deleteDigit = useCallStore((s) => s.deleteDigit);
  const clearDialedNumber = useCallStore((s) => s.clearDialedNumber);
  const voipStatus = useCallStore((s) => s.voipStatus);
  const voipDetail = useCallStore((s) => s.voipDetail);
  const activeCall = useCallStore((s) => s.activeCall);
  const callPhase = useCallStore((s) => s.callPhase);
  const isLiveCall = useCallStore((s) => s.isLiveCall);

  // Plain-English status only; raw provider errors are never shown.
  const networkKind = useConnectionKind();
  const lineIssue = voipStatus === 'unavailable' ? null : lineStatusText(voipStatus, voipDetail);

  const { data: contacts } = useContacts();
  const { startCall } = useCommunications();

  const match = useMemo(
    () => (dialedNumber.length >= 6 ? findContactByPhone(contacts, dialedNumber) : undefined),
    [contacts, dialedNumber],
  );

  // The number stays on the keypad while its call runs and clears once the
  // call has ended; a call that failed to start keeps it for a retry.
  const [dialledHere, setDialledHere] = useState(false);
  const callFromKeypad = dialledHere ? activeCall : null;
  useEffect(() => {
    if (!dialledHere) return;
    return useCallStore.subscribe((s) => {
      if (s.activeCall) return;
      setDialledHere(false);
      if (s.lastEndedCall && Date.now() - s.lastEndedCall.endedAt < 2000) clearDialedNumber();
    });
  }, [dialledHere, clearDialedNumber]);

  const connected = Boolean(callFromKeypad) && (!isLiveCall || callPhase === 'active' || callPhase === 'held');
  const dialState: DialState = !callFromKeypad ? 'idle' : connected ? 'answered' : 'ringing';

  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    if (!connected || !callFromKeypad) return;
    const update = () => setElapsed(Math.floor((Date.now() - callFromKeypad.startedAt) / 1000));
    update();
    const t = setInterval(update, 1000);
    return () => clearInterval(t);
  }, [connected, callFromKeypad]);

  const canCall = isDiallable(dialedNumber) && !activeCall;

  const handleCall = () => {
    if (!canCall) return;
    const number = match ? match.phone : dialedNumber;
    feedback.dial();
    setDialledHere(true);
    startCall(number, match);
  };

  const lineDot =
    voipStatus === 'online' || voipStatus === 'unavailable'
      ? ACCENT.mint
      : voipStatus === 'connecting'
        ? ACCENT.amber
        : ACCENT.red;
  const status =
    dialState === 'answered'
      ? { dot: ACCENT.mint, label: `Connected · ${formatDuration(Math.max(1, elapsed))}` }
      : dialState === 'ringing'
        ? { dot: ACCENT.aiBlue, label: 'Calling…' }
        : { dot: lineDot, label: `Business Line · ${formatUk(businessNumber)}` };

  return (
    <ScreenContainer
      header={<ScreenHeader title="Keypad" />}
      footer={<StandaloneTabBar activeName="keypad" />}
      scrollable
      padded={false}
    >
      <View style={styles.body}>
        <ConnectionStatusBar />
        <View style={styles.display}>
          <AppText style={styles.number} numberOfLines={1} adjustsFontSizeToFit>
            {dialedNumber ? formatUk(dialedNumber) : ' '}
          </AppText>
          <AppText variant="supporting" numberOfLines={1} style={styles.matchLine}>
            {match
              ? `${match.name} · ${contactCategoryLabel[match.category]}`
              : dialedNumber
                ? 'Not in ATS'
                : 'Enter a number'}
          </AppText>
          <View style={styles.statusPill} accessibilityLiveRegion="polite">
            <PulsingDot color={status.dot} size={8} />
            <AppText style={styles.statusText} numberOfLines={1}>
              {status.label}
            </AppText>
          </View>
          {lineIssue && networkKind !== 'offline' && dialState === 'idle' ? (
            <AppText variant="caption" style={styles.lineIssue}>
              {lineIssue}
            </AppText>
          ) : null}
        </View>

        <DialPad onDigit={appendDigit} onLongZero={() => appendDigit('+')} />

        <View style={styles.actions}>
          <View style={styles.side} />
          <DialButton
            state={dialState}
            disabled={dialState === 'idle' && !canCall}
            onPress={handleCall}
          />
          <View style={styles.side}>
            {dialedNumber.length > 0 && dialState === 'idle' ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Delete last digit"
                onPressIn={() => feedback.key()}
                onPress={deleteDigit}
                onLongPress={clearDialedNumber}
                hitSlop={10}
                style={({ pressed }) => [styles.backspace, pressed && styles.pressed]}
              >
                <Delete size={26} color={colors.black} />
              </Pressable>
            ) : null}
          </View>
        </View>
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  body: {
    paddingHorizontal: 20,
    paddingBottom: spacing.xl,
    gap: spacing.sm,
  },
  lineIssue: {
    marginTop: spacing.xs,
  },
  display: {
    alignItems: 'center',
    marginTop: spacing.xl,
    marginBottom: spacing.lg,
  },
  number: {
    fontFamily: fontFamily.extrabold,
    fontSize: 30,
    lineHeight: 38,
    letterSpacing: 0.3,
    textAlign: 'center',
    minHeight: 38,
  },
  matchLine: {
    marginTop: spacing.xs,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.md,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.line,
  },
  statusText: {
    fontFamily: fontFamily.bold,
    fontSize: 14,
    lineHeight: 20,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: spacing.lg,
  },
  side: {
    width: 88,
    alignItems: 'center',
  },
  backspace: {
    padding: spacing.sm,
  },
  pressed: {
    opacity: 0.6,
  },
});

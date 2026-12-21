import { useRouter } from 'expo-router';
import {
  ArrowRight,
  Database,
  Grip,
  Mic,
  MicOff,
  Pause,
  Pencil,
  Volume2,
  PhoneOff,
} from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CallControlButton } from '../components/calls/CallControlButton';
import { CallInsights } from '../components/calls/CallInsights';
import { ConnectedRing } from '../components/calls/ConnectedRing';
import { PoorConnectionBanner } from '../components/calls/PoorConnectionBanner';
import { DialPad } from '../components/calls/DialPad';
import { AppButton } from '../components/ui/AppButton';
import { AppText } from '../components/ui/AppText';
import { Avatar } from '../components/ui/Avatar';
import { popIn, PressableScale, PulsingDot, rise } from '../components/ui/motion';
import { useContact, useContacts } from '../hooks/useContacts';
import { callService } from '../services/callService';
import { isExpoGo } from '../services/voipService';
import { useCallStore } from '../store/callStore';
import { ACCENT, colors, fontFamily, layout, radius, spacing } from '../theme';
import { formatUk } from '../utils/formatPhone';
import { formatDuration } from '../utils/formatTime';

export default function ActiveCallScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const activeCall = useCallStore((s) => s.activeCall);
  const isMuted = useCallStore((s) => s.isMuted);
  const isOnHold = useCallStore((s) => s.isOnHold);
  const isSpeakerOn = useCallStore((s) => s.isSpeakerOn);
  const callPhase = useCallStore((s) => s.callPhase);
  const isLiveCall = useCallStore((s) => s.isLiveCall);
  const activeMobileCallUuid = useCallStore((s) => s.activeMobileCallUuid);
  const { toggleMute, toggleHold, toggleSpeaker, addCallNote, endCall, sendDtmf } =
    useCallStore();

  const contact = useContact(activeCall?.contactId);
  const { data: contacts } = useContacts();

  const [elapsed, setElapsed] = useState(0);
  const [keypadOpen, setKeypadOpen] = useState(false);
  const [dtmf, setDtmf] = useState('');
  const [transferOpen, setTransferOpen] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);
  const [noteText, setNoteText] = useState('');
  const [transferredTo, setTransferredTo] = useState<string | null>(null);

  useEffect(() => {
    if (!activeCall) return;
    const update = () =>
      setElapsed(Math.floor((Date.now() - activeCall.startedAt) / 1000));
    update();
    const t = setInterval(update, 1000);
    return () => clearInterval(t);
  }, [activeCall]);

  // After a call ends, ask for the outcome; otherwise just leave this screen.
  useEffect(() => {
    if (activeCall) return;
    const ended = useCallStore.getState().lastEndedCall;
    if (ended && Date.now() - ended.endedAt < 10000) {
      router.replace('/call-outcome');
    } else if (router.canGoBack()) router.back();
    else router.replace('/(tabs)/calls');
  }, [activeCall, router]);

  if (!activeCall) return <View style={styles.root} />;

  const handleEnd = () => {
    endCall();
    // The effect above navigates away once activeCall clears.
  };

  const handleSaveNote = () => {
    if (noteText.trim()) addCallNote(noteText.trim());
    setNoteText('');
    setNoteOpen(false);
  };

  const transferTargets = (contacts ?? []).filter(
    (c) => c.id !== activeCall.contactId,
  );

  // Live calls show the Telnyx phase until connected; the timer starts then.
  const connected = !isLiveCall || callPhase === 'active' || callPhase === 'held';
  const phaseLabel =
    callPhase === 'ringing' ? 'Ringing…' : callPhase === 'connecting' ? 'Connecting…' : 'Calling…';
  const statusLine = connected
    ? `${isOnHold ? 'On hold' : 'Connected'} · ${formatDuration(Math.max(1, elapsed))}`
    : phaseLabel;
  const number = formatUk(activeCall.phoneNumber);
  const subtitle =
    activeCall.displayName === number
      ? activeCall.displaySubtitle
      : `${activeCall.displaySubtitle} · ${number}`;

  return (
    <View style={[styles.root, { paddingTop: insets.top + spacing.xl }]}>
      {/* Status */}
      <Animated.View entering={FadeIn.duration(250)} style={styles.statusRow}>
        <View style={styles.statusPill} accessibilityLiveRegion="polite">
          <PulsingDot color={connected ? ACCENT.mint : ACCENT.aiBlue} size={8} />
          <AppText style={styles.statusText} color={colors.textPrimary}>
            {statusLine}
          </AppText>
          {activeCall.isRecording ? (
            <>
              <PulsingDot color={ACCENT.red} size={8} style={styles.recordingDot} />
              <AppText style={styles.statusText} color={colors.textPrimary}>
                Recording
              </AppText>
            </>
          ) : null}
        </View>
      </Animated.View>

      <View style={styles.poorBanner}>
        <PoorConnectionBanner />
      </View>

      {/* Caller */}
      <View style={styles.caller}>
        <Animated.View entering={popIn(40)}>
          <View style={styles.avatarRing}>
            <ConnectedRing size={layout.callAvatar} connected={connected}>
              <Avatar
                name={activeCall.displayName}
                size={layout.callAvatar}
                backgroundColor={colors.line}
                textColor={colors.textPrimary}
              />
            </ConnectedRing>
          </View>
        </Animated.View>
        <Animated.View entering={rise(90)} style={styles.callerTexts}>
          <AppText style={styles.callerName} color={colors.headerText}>
            {transferredTo ? `Transferring to ${transferredTo}…` : activeCall.displayName}
          </AppText>
          <AppText variant="body" color={colors.headerTextSecondary}>
            {subtitle}
          </AppText>
        </Animated.View>
      </View>

      {/* ATS card */}
      {contact?.atsId ? (
        <Animated.View
          entering={rise(130)}
          style={styles.atsCard}
        >
          <View style={styles.atsIcon}>
            <Database size={20} color={colors.secondary} />
          </View>
          <View style={styles.atsTexts}>
            <AppText variant="cardTitle">ATS record open</AppText>
            <AppText variant="supporting" color={colors.textSecondary} numberOfLines={1}>
              Open jobs: {contact.openJobs ?? 0}
              {contact.lastContact
                ? ` · Last contact: ${new Date(contact.lastContact).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`
                : ''}
            </AppText>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`View ATS record for ${contact.name}`}
            onPress={() =>
              router.push({ pathname: '/contact/[id]', params: { id: contact.id } })
            }
            hitSlop={8}
          >
            <AppText variant="bodyMedium" style={styles.viewLink}>
              View
            </AppText>
          </Pressable>
        </Animated.View>
      ) : null}

      {/* Server context + live text (mobile API) */}
      <CallInsights callUid={activeMobileCallUuid} connected={!isLiveCall || callPhase === 'active' || callPhase === 'held'} />

      {/* Controls */}
      <View style={styles.controls}>
        <Animated.View
          entering={rise(170)}
          style={styles.controlRow}
        >
          <CallControlButton
            icon={
              isMuted ? (
                <MicOff size={22} color={colors.textPrimary} />
              ) : (
                <Mic size={22} color={colors.textPrimary} />
              )
            }
            label="Mute"
            active={isMuted}
            onPress={toggleMute}
          />
          <CallControlButton
            icon={<Grip size={22} color={colors.textPrimary} />}
            label="Keypad"
            onPress={() => setKeypadOpen(true)}
          />
          <CallControlButton
            icon={<Volume2 size={22} color={colors.textPrimary} />}
            label="Speaker"
            active={isSpeakerOn}
            onPress={
              isExpoGo && isLiveCall
                ? () =>
                    Alert.alert(
                      'Speaker',
                      'Switching to loudspeaker needs the installed CallPilot app. In Expo Go, iOS picks the audio output — use the volume buttons, or Control Center to choose a device.',
                    )
                : toggleSpeaker
            }
          />
        </Animated.View>
        <Animated.View
          entering={rise(210)}
          style={styles.controlRow}
        >
          <CallControlButton
            icon={<Pause size={22} color={colors.textPrimary} />}
            label="Hold"
            active={isOnHold}
            onPress={toggleHold}
          />
          <CallControlButton
            icon={<ArrowRight size={22} color={colors.textPrimary} />}
            label="Transfer"
            onPress={() => setTransferOpen(true)}
          />
          <CallControlButton
            icon={<Pencil size={22} color={colors.textPrimary} />}
            label="Note"
            onPress={() => setNoteOpen(true)}
          />
        </Animated.View>
      </View>

      {/* End call */}
      <View style={[styles.endRow, { paddingBottom: insets.bottom + spacing.xxl }]}>
        <Animated.View entering={popIn(250)}>
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel="End call"
            onPress={handleEnd}
            scaleTo={0.85}
            style={styles.endButton}
          >
            <PhoneOff size={30} color={colors.onAccent} />
          </PressableScale>
        </Animated.View>
      </View>

      {/* In-call keypad overlay */}
      <Modal visible={keypadOpen} transparent animationType="slide" onRequestClose={() => setKeypadOpen(false)}>
        <View style={styles.sheetBackdrop}>
          <View style={[styles.sheet, { paddingBottom: insets.bottom + spacing.xl }]}>
            <AppText variant="cardTitle" align="center" style={styles.sheetTitle}>
              {dtmf || 'Keypad'}
            </AppText>
            <DialPad
              inCall
              onDigit={(d) => {
                sendDtmf(d);
                setDtmf((v) => (v + d).slice(-20));
              }}
            />
            <AppButton
              label="Close"
              onPress={() => {
                setKeypadOpen(false);
                setDtmf('');
              }}
              variant="secondary"
              fullWidth
            />
          </View>
        </View>
      </Modal>

      {/* Mock transfer selection */}
      <Modal visible={transferOpen} transparent animationType="slide" onRequestClose={() => setTransferOpen(false)}>
        <View style={styles.sheetBackdrop}>
          <View style={[styles.sheet, { paddingBottom: insets.bottom + spacing.xl }]}>
            <AppText variant="cardTitle" style={styles.sheetTitle}>
              Transfer call to…
            </AppText>
            {transferTargets.map((target) => (
              <Pressable
                key={target.id}
                accessibilityRole="button"
                accessibilityLabel={`Transfer to ${target.name}`}
                onPress={() => {
                  setTransferOpen(false);
                  setTransferredTo(target.name);
                  if (isLiveCall) {
                    // Server-side transfer (same endpoint the dashboard uses);
                    // the local leg ends when Telnyx completes the hand-off.
                    callService
                      .transferToNumber(target.phone)
                      .catch(() => setTransferredTo(null));
                    setTimeout(() => endCall(), 1500);
                  } else {
                    // Simulated: hand off, then end the local leg shortly after.
                    setTimeout(() => endCall(), 1200);
                  }
                }}
                style={({ pressed }) => [styles.transferRow, pressed && styles.pressed]}
              >
                <Avatar name={target.name} size={40} />
                <AppText variant="bodyMedium">{target.name}</AppText>
              </Pressable>
            ))}
            <AppButton
              label="Cancel"
              onPress={() => setTransferOpen(false)}
              variant="secondary"
              fullWidth
            />
          </View>
        </View>
      </Modal>

      {/* Call note */}
      <Modal visible={noteOpen} transparent animationType="slide" onRequestClose={() => setNoteOpen(false)}>
        <KeyboardAvoidingView
          style={styles.sheetBackdrop}
          behavior="padding"
        >
          <View style={[styles.sheet, { paddingBottom: insets.bottom + spacing.xl }]}>
            <AppText variant="cardTitle" style={styles.sheetTitle}>
              Call note
            </AppText>
            <TextInput
              value={noteText}
              onChangeText={setNoteText}
              placeholder="Saved to the call activity in the ATS"
              placeholderTextColor={colors.textMuted}
              multiline
              autoFocus
              style={styles.noteInput}
              accessibilityLabel="Call note"
            />
            <View style={styles.noteActions}>
              <AppButton
                label="Cancel"
                onPress={() => setNoteOpen(false)}
                variant="secondary"
                compact
                style={styles.noteAction}
              />
              <AppButton
                label="Save note"
                onPress={handleSaveNote}
                compact
                disabled={!noteText.trim()}
                style={styles.noteAction}
              />
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
  poorBanner: {
    paddingHorizontal: spacing.lg,
    marginTop: spacing.md,
  },
  statusRow: {
    alignItems: 'center',
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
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
  recordingDot: {
    marginLeft: spacing.sm,
  },
  caller: {
    alignItems: 'center',
    marginTop: spacing.xxl,
    gap: spacing.xs,
  },
  callerTexts: {
    alignItems: 'center',
    gap: spacing.xs,
  },
  avatarRing: {
    marginBottom: spacing.md,
  },
  callerName: {
    fontFamily: fontFamily.bold,
    fontSize: 28,
    lineHeight: 34,
  },
  atsCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    marginHorizontal: spacing.lg,
    marginTop: spacing.xxl,
  },
  atsIcon: {
    width: 40,
    height: 40,
    borderRadius: radius.sm,
    backgroundColor: colors.blueLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  atsTexts: {
    flex: 1,
    gap: 2,
  },
  viewLink: {
    textDecorationLine: 'underline',
  },
  controls: {
    flex: 1,
    justifyContent: 'center',
    gap: spacing.xxl,
  },
  controlRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: spacing.xl,
  },
  endRow: {
    alignItems: 'center',
  },
  endButton: {
    width: layout.dialBtn,
    height: layout.dialBtn,
    borderRadius: layout.dialBtn / 2,
    backgroundColor: colors.red,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.75,
  },
  sheetBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  sheet: {
    alignSelf: 'center',
    width: '100%',
    maxWidth: 430,
    backgroundColor: colors.background,
    borderTopLeftRadius: radius.xxl,
    borderTopRightRadius: radius.xxl,
    padding: spacing.xxl,
    gap: spacing.lg,
  },
  sheetTitle: {
    marginBottom: spacing.sm,
  },
  transferRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm,
  },
  noteInput: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    minHeight: 110,
    textAlignVertical: 'top',
    fontFamily: fontFamily.regular,
    fontSize: 15,
    color: colors.textPrimary,
  },
  noteActions: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  noteAction: {
    flex: 1,
  },
});

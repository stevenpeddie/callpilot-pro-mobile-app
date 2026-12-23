import { useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppButton } from '../components/ui/AppButton';
import { AppInput } from '../components/ui/AppInput';
import { AppText } from '../components/ui/AppText';
import { callExtrasService, outcomeErrorText } from '../services/callExtrasService';
import { feedback } from '../services/feedback';
import type { CallOutcome } from '../services/mobileApi';
import { useCallStore } from '../store/callStore';
import { colors, fontFamily, spacing } from '../theme';
import { formatDuration } from '../utils/formatTime';

const OUTCOMES: { value: CallOutcome; label: string }[] = [
  { value: 'interested', label: 'Interested' },
  { value: 'call_back', label: 'Call back' },
  { value: 'no_answer', label: 'No answer' },
  { value: 'left_voicemail', label: 'Left voicemail' },
  { value: 'not_interested', label: 'Not interested' },
  { value: 'do_not_contact', label: 'Do not contact' },
];

type CallbackChoice = 'later' | 'tomorrow' | 'week';

const CALLBACKS: { value: CallbackChoice; label: string }[] = [
  { value: 'later', label: 'In 2 hours' },
  { value: 'tomorrow', label: 'Tomorrow 9:00' },
  { value: 'week', label: 'Next week' },
];

/** ISO time for a call-back choice (server stores it as callback_at). */
function callbackAt(choice: CallbackChoice): string {
  const d = new Date();
  if (choice === 'later') return new Date(d.getTime() + 2 * 60 * 60 * 1000).toISOString();
  d.setDate(d.getDate() + (choice === 'tomorrow' ? 1 : 7));
  d.setHours(9, 0, 0, 0);
  return d.toISOString();
}

/**
 * After a call (guide section 13, POST calls/UID/outcome/): one outcome,
 * an optional note and, for "Call back", when. Skip leaves no record.
 */
export default function CallOutcomeScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const ended = useCallStore((s) => s.lastEndedCall);
  const clear = useCallStore((s) => s.clearLastEndedCall);

  const [outcome, setOutcome] = useState<CallOutcome | null>(null);
  const [callback, setCallback] = useState<CallbackChoice>('tomorrow');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Nothing to record (e.g. a reload): go back to Calls.
  useEffect(() => {
    if (!ended) router.replace('/(tabs)/calls');
  }, [ended, router]);

  const close = () => {
    clear();
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)/calls');
  };

  const save = async () => {
    if (!ended || !outcome || saving) return;
    setSaving(true);
    setError(null);
    try {
      const uid = ended.serverUid ?? (await callExtrasService.findRecentCallUid(ended.phoneNumber, ended.endedAt));
      if (!uid) throw new Error('not-found');
      await callExtrasService.saveOutcome(uid, {
        outcome,
        ...(note.trim() ? { note: note.trim().slice(0, 2000) } : {}),
        ...(outcome === 'call_back' ? { callback_at: callbackAt(callback) } : {}),
      });
      feedback.success();
      close();
    } catch (e) {
      feedback.error();
      setError(
        e instanceof Error && e.message === 'not-found'
          ? 'This call is still being saved. Try again in a moment.'
          : outcomeErrorText(e),
      );
    } finally {
      setSaving(false);
    }
  };

  if (!ended) return <View style={styles.root} />;

  return (
    <KeyboardAvoidingView style={styles.root} behavior="padding">
      <ScrollView
        contentContainerStyle={[styles.content, { paddingTop: insets.top + spacing.xl, paddingBottom: insets.bottom + spacing.xl }]}
        keyboardShouldPersistTaps="handled"
      >
        <AppText variant="screenTitle">How did it go?</AppText>
        <AppText variant="supporting" style={styles.sub}>
          {ended.displayName} · {formatDuration(ended.durationSeconds)}
        </AppText>

        <View style={styles.chips} accessibilityRole="radiogroup">
          {OUTCOMES.map((o) => {
            const selected = outcome === o.value;
            const danger = o.value === 'do_not_contact';
            return (
              <Pressable
                key={o.value}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                onPress={() => {
                  feedback.press();
                  setOutcome(o.value);
                }}
                style={[
                  styles.chip,
                  selected && (danger ? styles.chipDanger : styles.chipSelected),
                ]}
              >
                <AppText
                  style={styles.chipText}
                  color={selected ? colors.white : danger ? colors.redText : colors.textPrimary}
                >
                  {o.label}
                </AppText>
              </Pressable>
            );
          })}
        </View>

        {outcome === 'call_back' ? (
          <>
            <AppText variant="caption" style={styles.label}>
              CALL BACK
            </AppText>
            <View style={styles.chips}>
              {CALLBACKS.map((c) => {
                const selected = callback === c.value;
                return (
                  <Pressable
                    key={c.value}
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                    onPressIn={feedback.press}
                    onPress={() => setCallback(c.value)}
                    style={[styles.chip, selected && styles.chipSelected]}
                  >
                    <AppText style={styles.chipText} color={selected ? colors.white : colors.textPrimary}>
                      {c.label}
                    </AppText>
                  </Pressable>
                );
              })}
            </View>
          </>
        ) : null}

        {outcome === 'do_not_contact' ? (
          <AppText variant="supporting" color={colors.redText} style={styles.warning}>
            This marks the contact as Do Not Contact in CallPilot.
          </AppText>
        ) : null}

        <AppInput
          label="Note (optional)"
          value={note}
          onChangeText={setNote}
          placeholder="Anything worth remembering"
          multiline
          maxLength={2000}
        />

        {error ? (
          <AppText variant="supporting" color={colors.redText} style={styles.warning} accessibilityLiveRegion="polite">
            {error}
          </AppText>
        ) : null}

        <View style={styles.actions}>
          <AppButton label="Save outcome" onPress={() => void save()} disabled={!outcome} loading={saving} fullWidth />
          <AppButton label="Skip" variant="secondary" onPress={close} disabled={saving} fullWidth />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  content: { paddingHorizontal: spacing.xl, gap: spacing.md },
  sub: { marginTop: -spacing.xs, marginBottom: spacing.sm },
  label: { marginTop: spacing.sm, color: colors.textMuted },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: {
    paddingHorizontal: spacing.lg,
    paddingVertical: 10,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  chipSelected: { backgroundColor: colors.aiBlue, borderColor: colors.aiBlue },
  chipDanger: { backgroundColor: colors.red, borderColor: colors.red },
  chipText: { fontFamily: fontFamily.semibold, fontSize: 15 },
  warning: { marginTop: spacing.xs },
  actions: { gap: spacing.sm, marginTop: spacing.lg },
});

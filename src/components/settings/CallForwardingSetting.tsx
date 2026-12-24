import React, { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  CallForwarding,
  callForwardingService,
  isE164,
  normalizeForwardingNumber,
} from '../../services/callForwardingService';
import { accountCache } from '../../services/accountCache';
import { spacing } from '../../theme';
import { formatPhone } from '../../utils/formatPhone';
import { AppButton } from '../ui/AppButton';
import { AppInput } from '../ui/AppInput';
import { AppText } from '../ui/AppText';
import { BottomSheet } from '../ui/BottomSheet';
import { SettingsRow } from '../ui/SettingsRow';

const TITLE = 'Forward To Mobile';
const NUMBER_ERROR = 'Include the country code, e.g. +44 7911 123456.';

/** Off by default. Applies to normal phone calls only; WhatsApp calls go to voicemail. */
export function CallForwardingSetting() {
  const [saved, setSaved] = useState<CallForwarding | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [number, setNumber] = useState('');
  const [loadFailed, setLoadFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);

  const apply = useCallback((value: CallForwarding) => {
    setSaved(value);
    setEnabled(value.enabled);
    setNumber(value.number ? formatPhone(value.number) : '');
  }, []);

  /** Set once anything (cached or fresh) is on screen. */
  const shown = useRef(false);
  const fetchSetting = useCallback(() => {
    let fresh = false;
    // The last saved value shows at once; the server's answer replaces it.
    void accountCache.read<CallForwarding>('forwarding').then((cached) => {
      if (!cached || fresh || shown.current) return;
      shown.current = true;
      apply(cached);
    });
    callForwardingService
      .get()
      .then((value) => {
        fresh = true;
        shown.current = true;
        setLoadFailed(false);
        apply(value);
        void accountCache.write('forwarding', value);
      })
      // A failed refresh keeps a shown value; only an empty setting shows the error.
      .catch(() => {
        if (!shown.current) setLoadFailed(true);
      });
  }, [apply]);

  useEffect(() => {
    fetchSetting();
  }, [fetchSetting]);

  const retry = () => {
    setLoadFailed(false);
    fetchSetting();
  };

  const save = async (nextEnabled: boolean) => {
    const normalized = normalizeForwardingNumber(number);
    if (nextEnabled && !isE164(normalized)) {
      setError(NUMBER_ERROR);
      return;
    }
    setSaving(true);
    setError('');
    try {
      const value = await callForwardingService.save(nextEnabled, normalized);
      apply(value);
      void accountCache.write('forwarding', value);
      setEditing(false);
    } catch (failure) {
      // Keep what the server last confirmed; never show a setting that was not saved.
      setEnabled(saved?.enabled ?? false);
      setError(failure instanceof Error ? failure.message : 'Could not save this setting. Try again.');
    } finally {
      setSaving(false);
    }
  };

  const toggle = () => {
    if (saving || !saved) return;
    const next = !enabled;
    setEnabled(next);
    setError('');
    // Switching off, or on with a usable number, saves at once. Otherwise the
    // number sheet opens and nothing is saved until a valid number is entered.
    if (!next || isE164(normalizeForwardingNumber(number))) void save(next);
    else setEditing(true);
  };

  /** The number can be changed while forwarding is off; that never switches it on. */
  const saveNumber = () => {
    if (!isE164(normalizeForwardingNumber(number))) setError(NUMBER_ERROR);
    else void save(enabled);
  };

  /** Closing without saving puts back what the server holds. */
  const cancel = () => {
    setEditing(false);
    setError('');
    if (saved) apply(saved);
  };

  if (loadFailed) {
    return (
      <SettingsRow
        title={TITLE}
        note="Could not load."
        divider={false}
        right={<AppButton label="Retry" variant="secondary" compact onPress={retry} />}
      />
    );
  }

  const normalized = normalizeForwardingNumber(number);
  const dirty = saved !== null && (enabled !== saved.enabled || normalized !== saved.number);

  return (
    <>
      <SettingsRow
        title={TITLE}
        note={`After ${saved?.ringWindowSeconds ?? 45} seconds. Call charges apply.`}
        divider={false}
        on={enabled}
        onToggle={toggle}
        loading={!saved}
        disabled={saving}
      />
      {saved ? (
        <SettingsRow
          title="Mobile Number"
          value={saved.number ? formatPhone(saved.number) : 'Add'}
          onPress={() => setEditing(true)}
        />
      ) : null}
      {error && !editing ? (
        <AppText variant="supporting" style={styles.error}>
          {error}
        </AppText>
      ) : null}
      <BottomSheet visible={editing} title="Mobile Number" onClose={cancel}>
        <AppInput
          accessibilityLabel="Mobile number to ring"
          placeholder="+44 7911 123456"
          keyboardType="phone-pad"
          autoComplete="tel"
          autoFocus
          value={number}
          editable={!saving}
          onChangeText={(value) => {
            setNumber(value);
            setError('');
          }}
          onBlur={() => {
            if (isE164(normalized)) setNumber(formatPhone(normalized));
          }}
          error={error || undefined}
        />
        <View style={styles.actions}>
          <AppButton label="Cancel" variant="secondary" compact onPress={cancel} disabled={saving} style={styles.action} />
          <AppButton
            label="Save"
            accessibilityLabel="Save mobile number"
            compact
            loading={saving}
            disabled={saving || !dirty}
            onPress={saveNumber}
            style={styles.action}
          />
        </View>
      </BottomSheet>
    </>
  );
}

const styles = StyleSheet.create({
  error: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.md,
  },
  actions: {
    flexDirection: 'row',
    gap: spacing.md,
    marginTop: spacing.md,
  },
  action: {
    flex: 1,
  },
});

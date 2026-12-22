import React, { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  CallForwarding,
  callForwardingService,
  isE164,
  normalizeForwardingNumber,
} from '../../services/callForwardingService';
import { accountCache } from '../../services/accountCache';
import { colors, spacing } from '../../theme';
import { formatPhone } from '../../utils/formatPhone';
import { AppButton } from '../ui/AppButton';
import { AppInput } from '../ui/AppInput';
import { AppText } from '../ui/AppText';
import { ToggleRow } from '../ui/ToggleRow';

const TITLE = 'Forward To Mobile';
const NUMBER_ERROR = 'Include the country code, e.g. +44 7911 123456.';

interface CallForwardingSettingProps {
  /** Reports the number the server holds for the signed-in user. */
  onNumberLoaded?: (number: string) => void;
}

/** Off by default. Applies to normal phone calls only; WhatsApp calls go to voicemail. */
export function CallForwardingSetting({ onNumberLoaded }: CallForwardingSettingProps) {
  const [saved, setSaved] = useState<CallForwarding | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [number, setNumber] = useState('');
  const [loadFailed, setLoadFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const apply = useCallback((value: CallForwarding) => {
    setSaved(value);
    setEnabled(value.enabled);
    setNumber(value.number ? formatPhone(value.number) : '');
    onNumberLoaded?.(value.number);
  }, [onNumberLoaded]);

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
    // number field opens and nothing is saved until a valid number is entered.
    if (!next || isE164(normalizeForwardingNumber(number))) void save(next);
  };

  if (loadFailed) {
    return (
      <View style={styles.block}>
        <AppText variant="cardTitle">{TITLE}</AppText>
        <AppText variant="supporting" color={colors.textSecondary}>
          Could not load.
        </AppText>
        <AppButton label="Try again" variant="secondary" compact onPress={retry} />
      </View>
    );
  }

  const normalized = normalizeForwardingNumber(number);
  const dirty = saved !== null && (enabled !== saved.enabled || normalized !== saved.number);
  const subtitle = `After ${saved?.ringWindowSeconds ?? 45} seconds. Call charges apply.`;

  return (
    <View style={styles.block}>
      <ToggleRow title={TITLE} subtitle={subtitle} value={enabled} onToggle={toggle} />
      {saved && enabled ? (
        <>
          <AppInput
            label="Mobile number"
            accessibilityLabel="Mobile number to ring"
            placeholder="+44 7911 123456"
            keyboardType="phone-pad"
            autoComplete="tel"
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
          <AppButton
            label="Save"
            accessibilityLabel="Save mobile number"
            loading={saving}
            disabled={saving || !dirty}
            onPress={() => void save(true)}
          />
        </>
      ) : error ? (
        <AppText variant="caption" color={colors.error}>
          {error}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  block: {
    gap: spacing.md,
  },
});

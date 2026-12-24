import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { AppState } from 'react-native';
import { feedback } from '../services/feedback';
import { phoneSettingsService, type PhoneSettingKey, type PhoneSettings } from '../services/phoneSettingsService';
import { queryClient as appQueryClient } from '../services/queryClient';
import { useAuthStore } from '../store/authStore';
import { useCallStore } from '../store/callStore';

/** One copy per business and user; the whole cache is also cleared on sign-out. */
function usePhoneSettingsQuery() {
  const user = useAuthStore((s) => s.user);
  const queryKey = ['phone-settings', user?.organizationUid ?? '', user?.id ?? ''];
  // The API client already retries dropped connections and server errors.
  return { queryKey, ...useQuery({ queryKey, queryFn: () => phoneSettingsService.get(), retry: false }) };
}

const STOP_KEY = ['recording-stop-unconfirmed'];

/** Saves run one at a time, so an older reply can never replace a newer one. */
let saves: Promise<void> = Promise.resolve();

/** The server's warning while a recording may still be running, else ''. Outlives the Settings screen. */
function useStopWarning(): string {
  const { data } = useQuery({ queryKey: STOP_KEY, queryFn: () => '', enabled: false, gcTime: Infinity });
  return data ?? '';
}

function setStopWarning(message: string) {
  appQueryClient.setQueryData(STOP_KEY, message);
  if (!message || !useCallStore.getState().activeCall) return;
  // The call ending also ends its recording.
  const unsubscribe = useCallStore.subscribe((state) => {
    if (state.activeCall) return;
    unsubscribe();
    appQueryClient.setQueryData(STOP_KEY, '');
  });
}

/** False only when the user has Record Calls off and no recording may still be running. */
export function useMayBeRecording(): boolean {
  const { data } = usePhoneSettingsQuery();
  const warning = useStopWarning();
  return data?.record_calls !== false || warning !== '';
}

/** Server switches: move at once, go back if the server did not save it. */
export function usePhoneSettings() {
  const queryClient = useQueryClient();
  const { queryKey, data, error: loadError, isFetching, refetch } = usePhoneSettingsQuery();
  const [pending, setPending] = useState<PhoneSettings>({});
  const [saveError, setSaveError] = useState<{ key: PhoneSettingKey; message: string } | null>(null);
  const stopWarning = useStopWarning();

  // Another phone may have changed them: read again on opening Settings or returning to the app.
  useFocusEffect(
    useCallback(() => {
      void refetch();
      const subscription = AppState.addEventListener('change', (state) => {
        if (state === 'active') void refetch();
      });
      return () => subscription.remove();
    }, [refetch]),
  );

  const save = (key: PhoneSettingKey, next: boolean) => {
    if (pending[key] !== undefined) return;
    setSaveError(null);
    setPending((current) => ({ ...current, [key]: next }));
    saves = saves.then(async () => {
      try {
        const saved = await phoneSettingsService.save(key, next);
        // Drop any read that started before this save.
        await queryClient.cancelQueries({ queryKey });
        queryClient.setQueryData<PhoneSettings>(queryKey, saved.settings);
        if (key === 'record_calls') setStopWarning(saved.stopUnconfirmed ?? '');
        if (saved.stopUnconfirmed) feedback.error();
      } catch (failure) {
        setSaveError({ key, message: failure instanceof Error ? failure.message : 'Not saved. Try again.' });
        feedback.error();
        // The save may have reached the server: show what it holds.
        void queryClient.invalidateQueries({ queryKey });
      } finally {
        setPending(({ [key]: _done, ...rest }) => rest);
      }
    });
  };

  const retryStop = () => save('record_calls', false);

  const toggle = (key: PhoneSettingKey) => {
    if (data?.[key] === undefined) return;
    // Recording cannot go back on until the unconfirmed stop is settled.
    if (key === 'record_calls' && stopWarning) retryStop();
    else save(key, !data[key]);
  };

  return {
    settings: { ...data, ...pending } as PhoneSettings,
    toggle,
    isSaving: (key: PhoneSettingKey) => pending[key] !== undefined,
    /** Asking the server; a switch without a value shows a spinner meanwhile. */
    loading: isFetching,
    /**
     * Why these switches have no value, or ''. A reply that leaves one out, or
     * sends something other than on / off, counts as a failed load.
     */
    loadErrorFor: (keys: PhoneSettingKey[]) => {
      if (isFetching || keys.every((key) => data?.[key] !== undefined)) return '';
      return data ? 'Some settings need a CallPilot server update.' : loadError?.message ?? 'Could not load. Check your connection.';
    },
    reload: () => void refetch(),
    saveErrorFor: (keys: PhoneSettingKey[]) => (saveError && keys.includes(saveError.key) ? saveError.message : ''),
    stopWarning,
    retryStop,
    retrying: pending.record_calls !== undefined,
  };
}

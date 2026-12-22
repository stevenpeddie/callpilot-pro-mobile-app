import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { feedback } from '../services/feedback';
import { phoneSettingsService, type PhoneSettingKey, type PhoneSettings } from '../services/phoneSettingsService';

const QUERY_KEY = ['phone-settings'];

/** Server switches: moves at once, goes back if the server did not save it. */
export function usePhoneSettings() {
  const queryClient = useQueryClient();
  const { data } = useQuery({ queryKey: QUERY_KEY, queryFn: () => phoneSettingsService.get() });
  const [pending, setPending] = useState<PhoneSettings>({});
  const [failed, setFailed] = useState(false);

  const toggle = async (key: PhoneSettingKey) => {
    if (data?.[key] === undefined || pending[key] !== undefined) return;
    const next = !data[key];
    setFailed(false);
    setPending((current) => ({ ...current, [key]: next }));
    try {
      const saved = await phoneSettingsService.save(key, next);
      queryClient.setQueryData<PhoneSettings>(QUERY_KEY, (current) => ({ ...current, ...saved }));
    } catch {
      setFailed(true);
      feedback.error();
    } finally {
      setPending(({ [key]: _done, ...rest }) => rest);
    }
  };

  return { settings: { ...data, ...pending } as PhoneSettings, toggle, failed };
}

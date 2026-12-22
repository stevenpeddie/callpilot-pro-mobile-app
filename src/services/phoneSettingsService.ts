import { ApiError, apiRequest } from './api';
import { SERVICE_MODE, mockDelay } from './config';

/**
 * Business-line switches held by the CallPilot server
 * (GET / PATCH M settings/). The app shows only the switches the server
 * returns, so a switch can never appear before it really does something.
 */
export type PhoneSettingKey =
  | 'record_calls'
  | 'missed_call_text_back'
  | 'save_calls_to_crm'
  | 'speech_triggers'
  | 'sms_fallback';

export type PhoneSettings = Partial<Record<PhoneSettingKey, boolean>>;

const KEYS: PhoneSettingKey[] = [
  'record_calls',
  'missed_call_text_back',
  'save_calls_to_crm',
  'speech_triggers',
  'sms_fallback',
];
const PATH = '/jigsaw/mobile/settings/';

/** Keeps known switches with a real on / off value; everything else is ignored. */
export function toPhoneSettings(data: unknown): PhoneSettings {
  const source = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>;
  const settings: PhoneSettings = {};
  for (const key of KEYS) if (typeof source[key] === 'boolean') settings[key] = source[key];
  return settings;
}

const liveService = {
  async get(): Promise<PhoneSettings> {
    try {
      return toPhoneSettings(await apiRequest<unknown>(PATH));
    } catch (error) {
      // Server without these switches yet: show none.
      if (error instanceof ApiError && (error.status === 404 || error.status === 403)) return {};
      throw error;
    }
  },
  /** Resolves with the server's copy; rejects unless the server confirms the change. */
  async save(key: PhoneSettingKey, on: boolean): Promise<PhoneSettings> {
    const saved = toPhoneSettings(await apiRequest<unknown>(PATH, { method: 'PATCH', body: { [key]: on } }));
    if (saved[key] !== on) throw new Error('Not saved. Try again.');
    return saved;
  },
};

let mockState: PhoneSettings = Object.fromEntries(KEYS.map((key) => [key, true]));
const mockService: typeof liveService = {
  async get() {
    await mockDelay(100);
    return mockState;
  },
  async save(key, on) {
    await mockDelay(150);
    mockState = { ...mockState, [key]: on };
    return mockState;
  },
};

export const phoneSettingsService = SERVICE_MODE === 'live' ? liveService : mockService;

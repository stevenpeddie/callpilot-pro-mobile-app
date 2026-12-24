import { ApiError, apiRequest } from './api';
import { SERVICE_MODE, mockDelay } from './config';

/**
 * The signed-in user's own call switches in the selected business
 * (GET / PATCH M preferences/, shared with appearance, sounds and haptics).
 * A switch works only when the server returns a real on / off value for it, so
 * the app never shows a default the server did not confirm.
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
const PATH = '/jigsaw/mobile/preferences/';

/** Keeps known switches with a real on / off value; everything else is ignored. */
export function toPhoneSettings(data: unknown): PhoneSettings {
  const source = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>;
  const settings: PhoneSettings = {};
  for (const key of KEYS) if (typeof source[key] === 'boolean') settings[key] = source[key];
  return settings;
}

/** Why a Settings section could not be read, in words the user can act on. */
export function settingsLoadError(error: unknown): string {
  if (!(error instanceof ApiError)) return 'Could not load. Check your connection.';
  if (error.status === 404) return 'Not available until the CallPilot server is updated.';
  if (error.status === 401) return 'Your session has ended. Sign in again.';
  if (error.status === 403) return error.message || 'This phone does not have access to the selected business.';
  return 'Could not load. Try again.';
}

export interface SavedPhoneSettings {
  settings: PhoneSettings;
  /**
   * Record Calls is saved as off, but the server could not confirm that a call
   * already being recorded has stopped. Holds the server's explanation.
   */
  stopUnconfirmed?: string;
}

const liveService = {
  async get(): Promise<PhoneSettings> {
    try {
      return toPhoneSettings(await apiRequest<unknown>(PATH));
    } catch (error) {
      throw new Error(settingsLoadError(error));
    }
  },
  /** Resolves with the server's copy; rejects unless the server confirms the change. */
  async save(key: PhoneSettingKey, on: boolean): Promise<SavedPhoneSettings> {
    let data: unknown;
    let stopUnconfirmed: string | undefined;
    try {
      data = await apiRequest<unknown>(PATH, { method: 'PATCH', body: { [key]: on } });
    } catch (error) {
      if (!(error instanceof ApiError)) throw new Error('Not saved. Check your connection.');
      if (error.status === 409 && error.code === 'recording_stop_unconfirmed') {
        data = (error.body as { preferences?: unknown }).preferences;
        stopUnconfirmed = error.message;
      } else if (error.status === 400 || error.status === 403) {
        throw new Error(error.message || 'Not saved. Try again.');
      } else throw new Error('Not saved. Try again.');
    }
    const settings = toPhoneSettings(data);
    if (settings[key] !== on) throw new Error('Not saved. Try again.');
    return stopUnconfirmed ? { settings, stopUnconfirmed } : { settings };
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
    return { settings: mockState };
  },
};

export const phoneSettingsService = SERVICE_MODE === 'live' ? liveService : mockService;

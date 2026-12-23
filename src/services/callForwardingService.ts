import { apiRequest } from './api';
import { SERVICE_MODE, mockDelay } from './config';

/** "Forward To Mobile": rings the user's mobile when the app does not answer. */
export interface CallForwarding {
  enabled: boolean;
  /** E.164, or empty when no number has been saved. */
  number: string;
  ringWindowSeconds: number;
}

interface ApiForwarding {
  enabled?: boolean;
  number?: string | null;
  ring_window_seconds?: number;
}

const PATH = '/voice/api/mobile/forwarding/';
const E164 = /^\+[1-9]\d{7,14}$/;

/** The server requires exact E.164; spaces typed for readability are removed. */
export function normalizeForwardingNumber(input: string): string {
  return input.replace(/[\s().-]/g, '');
}

export function isE164(number: string): boolean {
  return E164.test(number);
}

function seconds(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : fallback;
}

function fromApi(api: ApiForwarding | null | undefined): CallForwarding {
  return {
    enabled: api?.enabled === true,
    number: typeof api?.number === 'string' ? api.number : '',
    ringWindowSeconds: seconds(api?.ring_window_seconds, 45),
  };
}

const liveService = {
  async get(): Promise<CallForwarding> {
    return fromApi(await apiRequest<ApiForwarding>(PATH));
  },
  /** Edits only the signed-in user's own preference in the selected business. */
  async save(enabled: boolean, number: string): Promise<CallForwarding> {
    const normalized = normalizeForwardingNumber(number);
    // A number is sent only when valid, so switching off never fails on a draft.
    const body = isE164(normalized) ? { enabled, number: normalized } : { enabled };
    return fromApi(await apiRequest<ApiForwarding>(PATH, { method: 'PATCH', body }));
  },
};

let mockState: ApiForwarding = { enabled: true, number: '+447700900456', ring_window_seconds: 45 };
const mockService: typeof liveService = {
  async get() {
    await mockDelay();
    return fromApi(mockState);
  },
  async save(enabled, number) {
    await mockDelay(300);
    const normalized = normalizeForwardingNumber(number);
    mockState = { enabled, number: isE164(normalized) ? normalized : mockState.number };
    return fromApi(mockState);
  },
};

export const callForwardingService = SERVICE_MODE === 'live' ? liveService : mockService;

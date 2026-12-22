import { Call, Contact, Voicemail } from '../types';
import { mockCalls, mockVoicemails } from '../data/mockCalls';
import { ApiError, apiRequest } from './api';
import { mobileApi } from './mobileApi';
import { SERVICE_MODE, mockDelay } from './config';
import { isAiScreeningCall } from '../utils/callKind';
import { nextOffset } from '../utils/callPaging';
import { ApiCall, ApiContact, ApiVoicemail, mapCall, mapContact, mapMobileCall, mapVoicemail } from './mappers';

/** One page of the mobile call history (guide section 13), 50 calls at most. */
async function getMobileCalls(offset: number): Promise<CallHistory> {
  const data = await mobileApi.calls({ period: 'all', offset });
  const results = data.results ?? [];
  const contacts: Record<string, Contact> = {};
  for (const c of results) {
    if (c.contact?.uid && !c.contact.is_staff) contacts[c.contact.uid] = mapContact(c.contact as ApiContact);
  }
  return { calls: results.map(mapMobileCall), contacts, next: nextOffset(data.next, offset, results.length) };
}

export interface CallHistory {
  calls: Call[];
  /** Contacts embedded in the call payloads, keyed by id. */
  contacts: Record<string, Contact>;
  /** Offset of the next (older) page; null when there is nothing older. */
  next: number | null;
}

export interface Colleague {
  uid: string;
  name: string;
  extension?: string;
}

export type TransferTarget = { extension_uid: string } | { number: string };

/** Accepts `{ <key>: [...] }`, DRF `{ results: [...] }` or a bare array. */
function listFrom<T>(payload: unknown, key: string): T[] {
  if (Array.isArray(payload)) return payload as T[];
  if (payload && typeof payload === 'object') {
    const data = payload as Record<string, unknown>;
    for (const k of [key, 'results', 'data']) {
      if (Array.isArray(data[k])) return data[k] as T[];
    }
  }
  return [];
}

const liveCallService = {
  /** Newest calls first, one page at a time. */
  async getCalls(offset = 0): Promise<CallHistory> {
    try {
      return await getMobileCalls(offset);
    } catch (error) {
      if (offset > 0 || !(error instanceof ApiError && (error.status === 404 || error.status === 403))) throw error;
    }
    const [all, missed] = await Promise.all([
      apiRequest<unknown>('/voice/api/calls/'),
      apiRequest<unknown>('/voice/api/calls/?filter=missed').catch(() => null),
    ]);
    const missedIds = new Set(listFrom<ApiCall>(missed, 'calls').map((c) => c.uid));
    const contacts: Record<string, Contact> = {};
    // The server excludes AI screening calls; this is a second guard.
    const listed = listFrom<ApiCall>(all, 'calls').filter((apiCall) => !isAiScreeningCall(apiCall.source));
    const calls = listed.map((apiCall) => {
      // A staff number is never linked to a candidate or client record.
      if (apiCall.is_internal) return mapCall({ ...apiCall, contact: null, contact_uid: null }, missedIds.has(apiCall.uid));
      if (apiCall.contact?.uid) {
        contacts[apiCall.contact.uid] = mapContact(apiCall.contact);
      }
      return mapCall(apiCall, missedIds.has(apiCall.uid));
    });
    calls.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
    return { calls, contacts, next: null };
  },

  async getVoicemails(): Promise<Voicemail[]> {
    const data = await apiRequest<unknown>('/voice/api/voicemails/');
    return listFrom<ApiVoicemail>(data, 'voicemails')
      .map(mapVoicemail)
      .sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  },

  async markVoicemailRead(uid: string): Promise<void> {
    await apiRequest(`/voice/api/voicemails/${uid}/read/`, { method: 'POST' }).catch(
      () => undefined,
    );
  },

  /** Colleagues the active call can be transferred to (same list as the dashboard). */
  async getColleagues(): Promise<Colleague[]> {
    const data = await apiRequest<unknown>('/voice/api/colleagues/');
    return listFrom<Colleague>(data, 'colleagues');
  },

  /** Transfers the signed-in user's active call; the server ends this leg. */
  async transfer(target: TransferTarget): Promise<void> {
    await apiRequest('/voice/api/transfer/', { method: 'POST', body: target });
  },
};

const mockCallService: typeof liveCallService = {
  async getCalls() {
    await mockDelay();
    return { calls: mockCalls, contacts: {}, next: null };
  },
  async getVoicemails() {
    await mockDelay();
    return mockVoicemails;
  },
  async markVoicemailRead() {},
  async getColleagues() {
    await mockDelay();
    return [
      { uid: 'mock-colleague-1', name: 'Priya Shah', extension: '102' },
      { uid: 'mock-colleague-2', name: 'Tom Baker', extension: '103' },
    ];
  },
  async transfer() {
    await mockDelay(300);
  },
};

export const callService = SERVICE_MODE === 'live' ? liveCallService : mockCallService;

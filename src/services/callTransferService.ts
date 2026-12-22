import { apiRequest } from './api';
import { newRequestKey } from './mobileApi';
import { SERVICE_MODE, mockDelay } from './config';
import type { TransferTarget } from './callService';
import { formatUk } from '../utils/formatPhone';

export type TransferMode = 'blind' | 'consult';
export interface TransferSession {
  uid: string;
  call_uid: string;
  mode: TransferMode;
  status: string;
  target: string;
  detail: string;
  can_complete: boolean;
  can_cancel: boolean;
}
export interface TransferAttempt {
  call_uid: string;
  request_key: string;
  mode: TransferMode;
  target: TransferTarget;
}
export const transferFinished = (session: TransferSession) => ['completed', 'recalled', 'ended'].includes(session.status);
const sessionPath = (uid: string) => `/voice/api/transfers/${encodeURIComponent(uid)}/`;

const live = {
  async prepare(phoneNumber: string, target: TransferTarget, mode: TransferMode): Promise<TransferAttempt> {
    const active = await apiRequest<{ call: { uid: string; channel: string; number: string } | null }>('/voice/api/active/');
    if (!active.call) throw new Error('Wait for your call to connect before transferring.');
    if (active.call.channel !== 'phone') throw new Error('Transfer is available for connected telephone calls.');
    if (formatUk(active.call.number) !== formatUk(phoneNumber)) throw new Error('Your active call changed. Reopen transfer on the current call.');
    return { call_uid: active.call.uid, request_key: newRequestKey(), mode, target };
  },
  start(attempt: TransferAttempt): Promise<TransferSession> {
    const { target, ...request } = attempt;
    return apiRequest('/voice/api/transfers/', { method: 'POST', body: { ...request, ...target } });
  },
  get(uid: string): Promise<TransferSession> { return apiRequest(sessionPath(uid)); },
  control(uid: string, action: 'complete' | 'cancel'): Promise<TransferSession> {
    return apiRequest(sessionPath(uid), { method: 'POST', body: { action } });
  },
};

const mockSessions = new Map<string, TransferSession>();
const mock: typeof live = {
  async prepare(_number, target, mode) { return { call_uid: 'demo-call', request_key: newRequestKey(), mode, target }; },
  async start(attempt) {
    await mockDelay();
    const existing = mockSessions.get(attempt.request_key);
    if (existing) return existing;
    const session = { uid: attempt.request_key, call_uid: attempt.call_uid, mode: attempt.mode,
      status: attempt.mode === 'consult' ? 'consulting' : 'completed',
      target: 'number' in attempt.target ? attempt.target.number : 'Demo colleague',
      detail: attempt.mode === 'consult' ? 'Speak to your colleague, then complete the transfer or return to the caller.' : 'Transfer completed.',
      can_complete: attempt.mode === 'consult', can_cancel: attempt.mode === 'consult' };
    mockSessions.set(session.uid, session);
    return session;
  },
  async get(uid) { return mockSessions.get(uid)!; },
  async control(uid, action) {
    const session = { ...mockSessions.get(uid)!, status: action === 'complete' ? 'completed' : 'recalled',
      detail: action === 'complete' ? 'Transfer completed.' : 'You are connected to the caller again.', can_complete: false, can_cancel: false };
    mockSessions.set(uid, session);
    return session;
  },
};

export const callTransferService = SERVICE_MODE === 'live' ? live : mock;

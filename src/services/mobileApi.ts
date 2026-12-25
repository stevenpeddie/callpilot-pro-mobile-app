/**
 * Typed client for the CallPilot mobile backend (`/api/v1/jigsaw/mobile/`,
 * "M" in mobile-atik-backend-setup.md). Shapes follow sections 9–14 of that
 * guide. Unknown extra properties are ignored; missing ones stay optional.
 */
import { apiRequest } from './api';

const M = (path: string) => `/jigsaw/mobile/${path}`;
const q = (params: Record<string, string | number | undefined | null>) => {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : '';
};

/** A fresh UUID v4 for `request_key` (one per deliberate operation). */
export function newRequestKey(): string {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (c?.randomUUID) return c.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    return (ch === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

/* ---------- shared objects (section 9) ---------- */

export interface MContact {
  uid: string;
  name: string;
  kind: 'candidate' | 'client' | 'supplier' | string;
  roles?: string[];
  phone: string;
  email?: string;
  ats_id?: string;
  ats_url?: string;
  status?: string;
  favourite?: boolean;
  skills?: string[];
  metadata?: Record<string, unknown>;
  created_at?: string;
  is_staff?: boolean;
  /** Mobile directory additions. */
  display_name?: string;
  display_kind?: string;
  warning?: string;
}

export interface MAttachment {
  uid: string;
  filename: string;
  content_type: string;
  size: number;
  /** Relative to the backend origin, not /api/v1. Needs auth headers. */
  download_url: string;
}

export interface MMessage {
  uid: string;
  contact: string | null;
  to_number: string;
  body: string;
  channel: 'whatsapp' | 'sms' | string;
  direction: 'inbound' | 'outbound' | string;
  status: string;
  template?: string;
  failure_reason?: string;
  attachments: MAttachment[];
  created_at: string;
  processing?: {
    category: string | null;
    status: string | null;
    hours_captured: boolean;
    routed_to_payroll: boolean;
  };
}

export interface MCall {
  uid: string;
  number: string;
  line: string;
  status: 'ringing' | 'in_progress' | 'completed' | 'missed' | 'no_answer' | 'failed' | string;
  direction: 'inbound' | 'outbound' | string;
  started_at: string;
  ended_at: string | null;
  duration_seconds: number;
  answer_path: string;
  contact_uid: string | null;
  contact_name: string | null;
  contact: MContact | null;
  match_state: 'matched' | 'ambiguous' | 'unknown' | string;
}

/* ---------- section 11: bootstrap ---------- */

export interface Capabilities {
  version: number;
  business_uid: string;
  device_uid: string;
  can_manage: boolean;
  /** Only the owner may delete calls and business numbers. Missing on an older server. */
  is_owner?: boolean;
  role: 'recruiter' | 'manager' | 'admin' | string;
  mode: 'observe' | 'live' | string;
  connections: Record<string, boolean>;
  features: Record<string, boolean | string>;
  endpoints?: Record<string, string>;
}

export interface SetupState {
  steps: { sign_in: boolean; crm_ats: boolean; business_line: boolean; test_call: boolean };
  completed: number;
  total: number;
  test_call_instruction?: string;
  native_push_registered?: boolean;
}

export interface Preferences {
  appearance: 'white' | 'black';
  sounds: boolean;
  haptics: boolean;
  user?: { id: number; name: string; email: string };
  role?: string;
}

/* ---------- section 12: directory, conversations, alerts ---------- */

export type ContactKindFilter = 'all' | 'candidate' | 'client' | 'supplier' | 'staff';

export interface ContactsPage {
  results: MContact[];
  count: number;
  next: number | null;
  last_synced_at: string | null;
  crm_record_counts: { candidates: number; clients: number; companies: number } | null;
}

export interface ConversationSummary {
  conversation_number: string;
  number: string;
  contact_uid: string | null;
  contact_name: string;
  contact_kind: string;
  message_count: number;
  channels: string[];
  last_message: MMessage | null;
  unread_count?: number;
  preview_prefix?: string;
}

export interface ConversationsPage {
  results: ConversationSummary[];
  count: number;
  next: number | null;
  previous: number | null;
  unread_count: number;
}

export interface ConversationPage {
  results: MMessage[];
  count: number;
  next: number | null;
  previous: number | null;
  conversation_number: string;
  conversation: ConversationSummary;
}

export interface MAlert {
  uid: string;
  kind: string;
  title: string;
  body: string;
  read: boolean;
  section: 'NEW' | 'EARLIER';
  created_at: string;
  contact_uid: string | null;
  call_uid: string | null;
  document_uid: string | null;
  color: 'red' | 'amber' | 'blue' | 'mint';
}

export interface AlertsPage {
  results: MAlert[];
  count: number;
  unread_count: number;
  next: number | null;
}

/* ---------- section 13: calls ---------- */

export interface CallSearchResult extends MCall {
  transcript_excerpt?: { text: string; match: boolean }[];
  recordings?: { uid: string; kind?: string; transcription_status?: string; audio_url: string }[];
}

export interface Pack {
  uid: string;
  call_uid: string;
  contact_uid: string;
  kind: 'sales_pack' | 'document_request' | 'client_terms' | string;
  /** Preparation status only; delivery is in `messages`. */
  status: string;
  sent_at: string | null;
  sales_pack: { steps?: Record<string, unknown>; terms?: Record<string, unknown>; delivery_statuses?: { status: string; channel: string }[] };
  actions: { uid: string; kind: string; status: string }[];
  messages: { uid: string; channel: string; status: string; failure_reason?: string }[];
}

export interface CallDetail extends MCall {
  recordings: { uid: string; transcript?: string; transcription_status?: string; audio_url: string }[];
  done_from_this_call: Pack[];
  outcome: { data: Record<string, unknown>; status: string } | null;
  assist_questions: string[];
  heard_facts: { data: Record<string, unknown>; status: string } | null;
}

export interface CallContext extends MCall {
  crm_status?: string;
  last_contact_at: string | null;
  last_three_activities: { kind: string; at: string; summary: string; call_uid?: string }[];
  open_jobs: { job_id: string | number; title: string }[];
  ats_context?: {
    status: 'refreshing' | 'ready' | 'not_connected' | 'not_matched' | 'setup_required' | string;
    placements: Record<string, unknown>[];
    open_jobs: Record<string, unknown>[];
    refreshed_at?: string | null;
  };
}

export interface LiveText {
  call_uid: string;
  state: 'waiting' | 'requested' | 'unavailable' | string;
  segments: { text: string; at: string; track: string }[];
  partial: string;
  trigger_previews: { action: string; label: string; preview_only: true }[];
  privacy_paused: boolean;
  assist_questions: string[];
  preview_notice?: string;
}

export type CallOutcome =
  | 'interested'
  | 'call_back'
  | 'no_answer'
  | 'left_voicemail'
  | 'not_interested'
  | 'do_not_contact';

export interface SavedOutcome {
  uid: string;
  status: string;
  outcome: CallOutcome;
  note: string;
  contact_uid: string;
  callback_at: string | null;
}

export type TimelineItem =
  | { type: 'call'; at: string; call: MCall }
  | { type: 'document'; at: string; uid: string; name: string; document_type: string; expiry_date: string | null; check_status?: string }
  | { type: 'message'; at: string; uid: string; channel: string; body: string; direction: string; status: string }
  | { type: 'expiry_warning'; at: string; uid: string; title: string };

/* ---------- client ---------- */

export const mobileApi = {
  capabilities: () => apiRequest<Capabilities>(M('capabilities/')),
  setup: () => apiRequest<SetupState>(M('setup/')),
  preferences: () => apiRequest<Preferences>(M('preferences/')),
  updatePreferences: (patch: Partial<Pick<Preferences, 'appearance' | 'sounds' | 'haptics'>>) =>
    apiRequest<Preferences>(M('preferences/'), { method: 'PATCH', body: patch }),

  contacts: (params: { q?: string; kind?: ContactKindFilter; offset?: number; limit?: number } = {}) =>
    apiRequest<ContactsPage>(M(`contacts/${q({ q: params.q?.slice(0, 200), kind: params.kind, offset: params.offset, limit: params.limit })}`)),

  conversations: (params: { q?: string; offset?: number; limit?: number } = {}) =>
    apiRequest<ConversationsPage>(M(`conversations/${q(params)}`)),
  conversation: (conversationNumber: string, params: { offset?: number; limit?: number } = {}) =>
    apiRequest<ConversationPage>(M(`conversation/${q({ conversation_number: conversationNumber, ...params })}`)),
  markConversationRead: (conversationNumber: string, throughMessageUid: string) =>
    apiRequest<{ conversation_number: string; read: boolean }>(M('conversation/'), {
      method: 'POST',
      body: { conversation_number: conversationNumber, through_message_uid: throughMessageUid },
    }),

  alerts: (offset = 0) => apiRequest<AlertsPage>(M(`alerts/${q({ offset })}`)),
  openAlert: (uid: string) => apiRequest<MAlert>(M(`alerts/${encodeURIComponent(uid)}/open/`), { method: 'POST', body: {} }),
  markAllAlertsRead: () =>
    apiRequest<{ marked_read: number; unread_count: number }>(M('alerts/'), { method: 'POST', body: { mark_all_read: true } }),

  calls: (params: { q?: string; period?: 'today' | 'week' | 'month' | 'all'; offset?: number } = {}) =>
    apiRequest<{ results: CallSearchResult[]; count: number; next: number | null }>(
      M(`calls/${q({ q: params.q?.slice(0, 200), period: params.period, offset: params.offset })}`),
    ),
  call: (uid: string) => apiRequest<CallDetail>(M(`calls/${encodeURIComponent(uid)}/`)),
  callContext: (uid: string) => apiRequest<CallContext>(M(`calls/${encodeURIComponent(uid)}/context/`)),
  liveText: (uid: string) => apiRequest<LiveText>(M(`calls/${encodeURIComponent(uid)}/live/`)),
  assist: (uid: string) =>
    apiRequest<{ uncovered_questions: string[]; status?: string }>(M(`calls/${encodeURIComponent(uid)}/assist/`), { method: 'POST', body: {} }),
  translate: (uid: string) =>
    apiRequest<{ english: string; detected_language: string; machine_translation: boolean }>(
      M(`calls/${encodeURIComponent(uid)}/translation/`),
      { method: 'POST', body: {} },
    ),
  setRecordingPaused: (uid: string, paused: boolean, requestKey: string) =>
    apiRequest<{ status: string; paused: boolean; provider_controls_confirmed?: boolean }>(
      M(`calls/${encodeURIComponent(uid)}/recording/`),
      { method: 'POST', body: { paused, request_key: requestKey } },
    ),
  addNote: (uid: string, text: string, requestKey: string) =>
    apiRequest<{ uid: string; status: string }>(M(`calls/${encodeURIComponent(uid)}/notes/`), {
      method: 'POST',
      body: { text, request_key: requestKey },
    }),
  saveOutcome: (uid: string, body: { outcome: CallOutcome; note?: string; callback_at?: string }) =>
    apiRequest<SavedOutcome>(M(`calls/${encodeURIComponent(uid)}/outcome/`), { method: 'POST', body }),
  packs: (uid: string) => apiRequest<{ results: Pack[] }>(M(`calls/${encodeURIComponent(uid)}/packs/`)),
  createPack: (
    uid: string,
    body:
      | { contact_uid: string; kind: 'sales_pack'; work_types: ('temp' | 'perm')[]; include_credit: boolean }
      | { contact_uid: string; kind: 'document_request' },
  ) => apiRequest<Pack>(M(`calls/${encodeURIComponent(uid)}/packs/`), { method: 'POST', body }),

  timeline: (contactUid: string) =>
    apiRequest<{ contact_uid: string; warning: string; results: TimelineItem[] }>(
      M(`contacts/${encodeURIComponent(contactUid)}/timeline/`),
    ),
};

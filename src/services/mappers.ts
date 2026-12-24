import type { CallSearchResult, ConversationSummary, MAlert, MMessage } from './mobileApi';
import { callKindFrom } from '../utils/callKind';
import {
  atsStatusLabel,
  attachmentKindFor,
  displayName,
  documentNameFromFile,
  documentTypeLabel,
  mentionsHours,
} from '../utils/messageMeta';
import { alertDetail, alertNameFromTitle, alertTypeOf } from '../utils/alertMeta';
import { companyName } from '../utils/contactDisplay';
import {
  ATSActivity,
  ATSDocument,
  AppAlert,
  Call,
  Contact,
  ContactCategory,
  Conversation,
  Message,
  MessageChannel,
  MessageDeliveryStatus,
  Voicemail,
} from '../types';

/* ---------- raw API shapes (as returned by the CallPilot API) ---------- */

export interface ApiAddress {
  street?: string;
  city?: string;
  postcode?: string;
  postalCode?: string;
  country?: string;
}

export interface ApiContact {
  uid: string;
  name: string;
  kind: string;
  phone: string;
  email?: string;
  ats_id?: string;
  status?: string;
  favourite?: boolean;
  skills?: string[];
  /** JobAdder client contacts carry `company` as an object. */
  metadata?: {
    source?: string;
    company?: string | { name?: string } | null;
    company_phone?: string;
    office_phone?: string;
    position?: string;
    address?: ApiAddress | null;
  };
  /** Full contact page (M contact edit). */
  first_name?: string;
  last_name?: string;
  company?: string | { name?: string } | null;
  job_title?: string;
  social_url?: string;
  street?: string;
  city?: string;
  postcode?: string;
  country?: string;
  note?: string;
  /** pending / failed until the daily CRM / ATS update has run. */
  ats_sync_status?: string;
  /** Safe explanation when the status is failed. */
  ats_sync_error?: string;
  mobile?: string | null;
  office_phone?: string | null;
  company_phone?: string | null;
  is_internal?: boolean;
  is_staff?: boolean;
  created_at?: string;
  ats_url?: string;
  /** Mobile directory (M contacts/) additions. */
  display_name?: string;
  display_kind?: string;
  warning?: string;
  documents?: ApiDocument[];
  activity?: ApiActivity[];
  /** Latest automatic number change (Go-Live pack S5), when the server sends one. */
  number_change?: {
    uid?: string;
    source?: string;
    changed_at?: string;
    old_mobile?: string | null;
    undo_until?: string | null;
  } | null;
}

export interface ApiDocument {
  uid: string;
  contact: string;
  document_type: string;
  filename?: string;
  status: string;
  received_at?: string;
  created_at?: string;
  expiry_date?: string | null;
  /** whatsapp, sms, email or upload, when the server sends it. */
  channel?: string | null;
  download_url?: string | null;
}

export interface ApiActivity {
  uid: string;
  kind: string;
  status?: string;
  payload?: {
    summary?: string;
    command?: string;
    transcript_excerpt?: string;
    [key: string]: unknown;
  };
  created_at?: string;
}

export interface ApiCall {
  uid: string;
  direction: 'inbound' | 'outbound' | string;
  number: string;
  status: string;
  started_at: string;
  duration: number;
  has_voicemail?: boolean;
  contact_uid?: string | null;
  contact?: ApiContact | null;
  /** Name the dashboard shows for the caller. */
  contact_name?: string | null;
  hangup_cause?: string;
  /** answered, missed, no_answer or voicemail, when the server sends it. */
  outcome?: string | null;
  /** "ai_screening" calls are made by the AI agent and are not listed. */
  source?: string | null;
  /** The other party is one of the business's own staff numbers. */
  is_internal?: boolean;
  /** How the call was answered: app, browser, forwarded_mobile, voicemail or blank. */
  answer_path?: string | null;
  /** Route taken after the app did not answer, when there was one. */
  fallback_path?: string | null;
}

const CALL_PATH_LABELS: Record<string, string> = {
  app: 'Answered in app',
  browser: 'Answered on computer',
  forwarded_mobile: 'Forwarded to mobile',
  voicemail: 'Voicemail',
};

/** Only known routes are shown; an unrecognised server value is never echoed. */
export function callPathLabel(answerPath?: string | null, fallbackPath?: string | null): string | undefined {
  return CALL_PATH_LABELS[answerPath ?? ''] ?? CALL_PATH_LABELS[fallbackPath ?? ''];
}

export interface ApiMessage {
  uid: string;
  contact?: string | null;
  to_number?: string;
  body: string;
  channel: string;
  direction: 'inbound' | 'outbound' | string;
  status: string;
  template?: string;
  attachments?: {
    filename?: string;
    url?: string;
    content_type?: string;
    mime_type?: string;
    document_type?: string | null;
    classification?: string | null;
  }[];
  /** Set by the server when hours in the message were sent to Timesheets. */
  hours_captured?: boolean;
  is_read?: boolean;
  created_at: string;
}

export interface ApiVoicemail {
  uid: string;
  contact_uid?: string | null;
  number?: string;
  from_number?: string;
  /** Field name used by the dashboard's voicemail feed. */
  from?: string;
  duration?: number;
  transcript?: string;
  read?: boolean;
  is_read?: boolean;
  created_at?: string;
}

export interface ApiAlert {
  uid: string;
  title: string;
  body: string;
  kind: string;
  read: boolean;
  action?: string;
  payload?: { contact_uid?: string; command?: string; [key: string]: unknown };
  resolved_at?: string | null;
  created_at: string;
}

/* --------------------------------- mappers -------------------------------- */

/**
 * The API returns ISO timestamps with microseconds and mixed suffixes
 * ("…41.564646+00:00" and "…48.821405Z"). Hermes (the phone's JS engine)
 * only reliably parses millisecond precision, and the mixed suffixes break
 * string-based sorting, so every timestamp is normalised here once.
 */
function toIso(value: string | null | undefined): string {
  if (!value) return new Date().toISOString();
  const date = new Date(value.replace(/\.(\d{3})\d+/, '.$1'));
  return Number.isNaN(date.getTime()) ? value : date.toISOString();
}

function toCategory(kind: string | null | undefined, isStaff?: boolean): ContactCategory {
  if (isStaff) return 'staff';
  const k = (kind ?? '').toLowerCase();
  if (/^(staff|internal|employee|team|user|consultant)$/.test(k)) return 'staff';
  if (k === 'candidate') return 'candidate';
  if (k === 'supplier') return 'supplier';
  return 'client';
}

/** Mobile first; contacts with no mobile use the company / office number. */
function bestPhone(...numbers: (string | null | undefined)[]): string {
  return numbers.find((n) => typeof n === 'string' && n.trim())?.trim() ?? '';
}

export function mapContact(api: ApiContact): Contact {
  // A full profile says exactly which number and name is which, so a cleared
  // field stays empty instead of falling back to older data.
  const exactNumbers = Boolean(api.mobile || api.office_phone);
  const exactName = Boolean(api.first_name || api.last_name);
  return {
    id: api.uid,
    // Display only (never written back to the ATS): "ABDULLAH AL-AZZAWI" -> "Abdullah Al-Azzawi".
    name: api.display_name || displayName(api.name),
    phone: bestPhone(api.mobile, api.phone, api.office_phone, api.company_phone, api.metadata?.office_phone, api.metadata?.company_phone),
    email: api.email || undefined,
    category: toCategory(api.kind, api.is_internal || api.is_staff),
    company: companyName(api.company ?? api.metadata?.company) || undefined,
    jobTitle: api.job_title ?? api.metadata?.position ?? undefined,
    firstName: exactName ? api.first_name ?? '' : undefined,
    lastName: exactName ? api.last_name ?? '' : undefined,
    mobile: api.mobile || (exactNumbers && api.mobile === '' ? '' : undefined),
    socialUrl: api.social_url || undefined,
    workPhone: api.office_phone || (exactNumbers && api.office_phone === '' ? '' : api.metadata?.office_phone || undefined),
    address: {
      street: api.street ?? api.metadata?.address?.street,
      city: api.city ?? api.metadata?.address?.city,
      postcode: api.postcode ?? api.metadata?.address?.postcode ?? api.metadata?.address?.postalCode,
      country: api.country ?? api.metadata?.address?.country,
    },
    note: api.note || undefined,
    atsSync: api.ats_sync_status === 'pending' || api.ats_sync_status === 'failed' ? api.ats_sync_status : undefined,
    atsSyncError: (api.ats_sync_status === 'failed' && api.ats_sync_error) || undefined,
    isFavourite: Boolean(api.favourite),
    atsId: api.ats_id || undefined,
    atsStatus: atsStatusLabel(api.status),
    lastContact: api.created_at ? toIso(api.created_at) : undefined,
    warning: api.warning || undefined,
    atsUrl: api.ats_url || undefined,
    numberChange: api.number_change?.changed_at
      ? {
          id: api.number_change.uid,
          source: api.number_change.source ?? '',
          changedAt: toIso(api.number_change.changed_at),
          previousNumber: api.number_change.old_mobile || undefined,
          undoUntil: api.number_change.undo_until ? toIso(api.number_change.undo_until) : undefined,
        }
      : undefined,
  };
}

/** Contact as returned by production `/contacts/` (dashboard phone page). */
export interface ApiOrgContact {
  id: number | string;
  first_name?: string;
  last_name?: string;
  full_name?: string;
  phone?: string | null;
  email?: string;
  company_name?: string;
  mobile?: string | null;
  office_phone?: string | null;
  company_phone?: string | null;
  is_internal?: boolean;
  origin?: string | null;
  external_id?: string | null;
  candidate_id?: string | null;
  status?: string;
  created_at?: string;
}

export function mapOrgContact(api: ApiOrgContact): Contact {
  const name =
    api.full_name ||
    [api.first_name, api.last_name].filter(Boolean).join(' ').trim() ||
    api.email ||
    api.phone ||
    'Unknown contact';
  return {
    id: String(api.id),
    name: displayName(name),
    phone: bestPhone(api.mobile, api.phone, api.office_phone, api.company_phone),
    email: api.email || undefined,
    category: toCategory(api.origin ?? (api.candidate_id ? 'candidate' : 'contact'), api.is_internal),
    company: companyName(api.company_name) || undefined,
    isFavourite: false,
    atsId: api.candidate_id || api.external_id || undefined,
    atsStatus: atsStatusLabel(api.status),
    lastContact: api.created_at ? toIso(api.created_at) : undefined,
  };
}

const DOC_STATUS: Record<string, ATSDocument['status']> = {
  received: 'received',
  received_unverified: 'received',
  verified: 'working',
  working: 'working',
  requested: 'waiting',
  waiting: 'waiting',
};

function humanize(value: string): string {
  const cleaned = value.replace(/[._-]+/g, ' ').trim();
  return cleaned ? cleaned[0].toUpperCase() + cleaned.slice(1) : value;
}

const DOC_CHANNELS: Record<string, ATSDocument['channel']> = {
  whatsapp: 'whatsapp',
  sms: 'sms',
  email: 'email',
  upload: 'upload',
};

export function mapDocument(api: ApiDocument): ATSDocument {
  const fromFile = documentNameFromFile(api.filename);
  return {
    id: api.uid,
    contactId: api.contact,
    // Classified type ("Right to Work"); never "received.jpg" or "being classified".
    name: documentTypeLabel(api.document_type) ?? (/being classified/i.test(fromFile) ? 'Document' : fromFile),
    status: DOC_STATUS[api.status] ?? 'waiting',
    expiresOn: api.expiry_date || undefined,
    receivedAt: api.received_at || api.created_at || undefined,
    channel: DOC_CHANNELS[(api.channel ?? '').toLowerCase()],
    // GET J documents/DOCUMENT_UUID/download/ (guide section 13), relative to the origin.
    downloadUrl: api.download_url || `/api/v1/jigsaw/documents/${encodeURIComponent(api.uid)}/download/`,
    filename: api.filename || undefined,
  };
}

export function mapActivity(api: ApiActivity, contactId: string): ATSActivity {
  const kind = api.kind ?? '';
  const type: ATSActivity['type'] = kind.includes('call')
    ? 'call'
    : kind.includes('voicemail')
      ? 'voicemail'
      : kind.includes('message') || kind.includes('sms') || kind.includes('whatsapp')
        ? 'message'
        : 'note';
  return {
    id: api.uid,
    contactId,
    type,
    title: humanize(kind) || 'Activity',
    detail:
      api.payload?.summary ??
      api.payload?.transcript_excerpt ??
      (api.status ? humanize(api.status) : ''),
    timestamp: toIso(api.created_at),
  };
}

export function mapCall(api: ApiCall, missed: boolean): Call {
  return {
    id: api.uid,
    contactId: api.contact?.uid ?? api.contact_uid ?? undefined,
    contactName: api.contact_name || api.contact?.name || undefined,
    phoneNumber: api.number ?? '',
    direction: missed ? 'missed' : api.direction === 'inbound' ? 'incoming' : 'outgoing',
    channel: 'business',
    durationSeconds: api.duration ?? 0,
    timestamp: toIso(api.started_at),
    isRecorded: false, // recording metadata is not exposed per call yet
    hasVoicemail: Boolean(api.has_voicemail),
    pathLabel: callPathLabel(api.answer_path, api.fallback_path),
    kind: callKindFrom({
      direction: api.direction,
      outcome: api.outcome,
      status: api.status,
      durationSeconds: api.duration ?? 0,
      hasVoicemail: Boolean(api.has_voicemail),
      missed,
    }),
    isStaff: api.is_internal === true,
  };
}

/** Mobile call (M calls/): status missed/no_answer is a missed call. */
export function mapMobileCall(api: CallSearchResult): Call {
  const missed = api.direction === 'inbound' && (api.status === 'missed' || api.status === 'no_answer');
  const staff = api.contact?.is_staff === true;
  return {
    ...mapCall(
      {
        uid: api.uid,
        direction: api.direction,
        number: api.number,
        status: api.status,
        started_at: api.started_at,
        duration: api.duration_seconds ?? 0,
        contact_uid: staff ? null : api.contact_uid,
        contact: staff ? null : (api.contact as ApiContact | null),
        contact_name: api.contact_name,
        answer_path: api.answer_path,
        is_internal: staff,
      },
      missed,
    ),
    isRecorded: (api.recordings?.length ?? 0) > 0,
  };
}

export const MESSAGE_STATUS_PUBLIC: Record<string, MessageDeliveryStatus> = {
  queued: 'pending',
  sending: 'pending',
  // Alerts-only (observe) mode records the message without sending it.
  observed: 'pending',
  cancelled: 'failed',
  sent: 'sent',
  delivered: 'delivered',
  read: 'read',
  failed: 'failed',
  needs_review: 'failed',
};

function toChannel(channel: string): MessageChannel {
  return channel === 'whatsapp' || channel === 'email' ? channel : 'sms';
}

/** Conversation ids encode contact + channel so chats open with no history. */
export function conversationId(contactId: string, channel: MessageChannel): string {
  return `${contactId}__${channel}`;
}

/**
 * Messages from numbers with no ATS contact are keyed by the number itself
 * (the web dashboard shows these too). Such ids start with "+".
 */
export function isPhoneConversationKey(contactId: string): boolean {
  return contactId.startsWith('+');
}

export function parseConversationId(
  id: string,
): { contactId: string; channel: MessageChannel } {
  const [contactId, channel] = id.split('__');
  return { contactId, channel: toChannel(channel ?? '') };
}

export function mapMessage(api: ApiMessage): Message | null {
  // Conversations are keyed by the ATS contact when there is one,
  // otherwise by the phone number — matching the web dashboard.
  const key = api.contact ?? api.to_number;
  if (!key) return null;
  const channel = toChannel(api.channel);
  // Email is shown only from known contacts.
  if (channel === 'email' && !api.contact) return null;
  const attachment = api.attachments?.[0];
  const kind = attachmentKindFor(attachment?.filename, attachment?.content_type ?? attachment?.mime_type);
  return {
    id: api.uid,
    conversationId: conversationId(key, channel),
    sender: api.direction === 'inbound' ? 'contact' : 'user',
    channel,
    type: attachment ? (kind === 'document' ? 'file' : 'image') : 'text',
    title: api.template === 'document_request' ? 'Document request' : undefined,
    content: cleanBody(api.body),
    attachmentName: attachment?.filename,
    attachmentUri: attachment?.url,
    attachmentKind: attachment ? kind : undefined,
    documentType: documentTypeLabel(attachment?.document_type ?? attachment?.classification),
    hoursCaptured:
      api.hours_captured ?? (api.direction === 'inbound' && mentionsHours(api.body)),
    timestamp: toIso(api.created_at),
    status:
      api.direction === 'inbound' ? undefined : (MESSAGE_STATUS_PUBLIC[api.status] ?? 'sent'),
    isTemplate: Boolean(api.template),
  };
}

/**
 * Mobile API message (guide section 9) in a server thread. Attachments use
 * the origin-relative private `download_url`; hours are "captured" when
 * classified and "routed" only when payroll forwarding is confirmed.
 */
export function mapMobileMessage(api: MMessage, threadId: string, attachmentIndex = 0): Message {
  const channel = toChannel(api.channel);
  const attachment = api.attachments?.[attachmentIndex];
  const kind = attachmentKindFor(attachment?.filename, attachment?.content_type);
  const outbound = api.direction !== 'inbound';
  return {
    // Extra attachments of one message get their own bubble: "uid#1", "uid#2".
    id: attachmentIndex ? `${api.uid}#${attachmentIndex}` : api.uid,
    conversationId: threadId,
    sender: outbound ? 'user' : 'contact',
    channel,
    type: attachment ? (kind === 'document' ? 'file' : 'image') : 'text',
    title: api.template === 'document_request' ? 'Document request' : undefined,
    // The caption belongs to the first bubble only.
    content: attachmentIndex ? undefined : cleanBody(api.body),
    attachmentName: attachment?.filename,
    attachmentUri: attachment?.download_url,
    attachmentKind: attachment ? kind : undefined,
    documentType: documentTypeLabel(api.processing?.category),
    hoursCaptured: Boolean(api.processing?.hours_captured),
    hoursRouted: Boolean(api.processing?.routed_to_payroll),
    timestamp: toIso(api.created_at),
    status: outbound ? (MESSAGE_STATUS_PUBLIC[api.status] ?? 'sent') : undefined,
    serverStatus: api.status,
    failureReason: api.failure_reason || undefined,
    isTemplate: Boolean(api.template),
  };
}

/**
 * Every attachment of a thread message as its own bubble, so a received
 * photo and PDF sent together both show in the conversation.
 */
export function mapMobileMessages(api: MMessage, threadId: string): Message[] {
  const count = Math.max(1, api.attachments?.length ?? 0);
  return Array.from({ length: count }, (_, i) => mapMobileMessage(api, threadId, i));
}

/** Email threads with no known contact are not shown in Messages. */
export function isUnknownEmailThread(api: ConversationSummary): boolean {
  return !api.contact_uid && api.channels.length > 0 && api.channels.every((c) => c === 'email');
}

/** One server thread per number across WhatsApp, SMS and Email (M conversations/). */
export function mapConversationSummary(api: ConversationSummary): Conversation {
  const id = api.conversation_number;
  const last = api.last_message ? mapMobileMessage(api.last_message, id) : null;
  return {
    id,
    contactId: api.contact_uid ?? (api.number || id),
    channel: last?.channel ?? toChannel(api.channels.includes('whatsapp') ? 'whatsapp' : api.channels[0] ?? 'sms'),
    lastMessagePreview: last ? messagePreview(last) : '',
    lastMessageAt: last?.timestamp ?? '',
    unreadCount: api.unread_count ?? 0,
    lastSender: api.preview_prefix ? 'user' : last?.sender,
    hoursCaptured: Boolean(last?.hoursCaptured),
    number: api.number,
    contactName: api.contact_name || undefined,
    contactKind: api.contact_kind || undefined,
    serverThread: true,
    channels: api.channels.map(toChannel),
  };
}

/** Provider placeholders such as "[Received image]" are never shown. */
const BODY_PLACEHOLDER = /\[(received|sent) (image|photo|document|file|audio|video)\]/gi;
/** Names the provider made up ("received.jpg", "IMG-2031.png") say nothing. */
const AUTO_FILE = /^(received|image|img|photo|document|file|unclassified)[\w-]*\.[a-z0-9]+$/i;

function cleanBody(body?: string | null): string {
  return (body ?? '').replace(BODY_PLACEHOLDER, '').trim();
}

/**
 * List preview (Go-Live pack messagePreview): "Photo", "Document · Passport.pdf"
 * or the text. The "You: " prefix is added by the row.
 */
export function messagePreview(message: Message): string {
  if (message.type === 'image' || message.type === 'file') {
    if (message.attachmentKind !== 'document') return 'Photo';
    const file = message.attachmentName?.split(/[\\/]/).pop();
    const name = file && !AUTO_FILE.test(file) ? file.replace(/_/g, ' ') : message.documentType;
    return name ? `Document · ${name}` : 'Document';
  }
  return cleanBody(message.content).replace(/\s+/g, ' ');
}

/**
 * One row per contact (Fix list §3.1): SMS and WhatsApp threads with the
 * same person merge; the row shows the latest message and its channel.
 */
export function mergeConversationsByContact(conversations: Conversation[]): Conversation[] {
  const byContact = new Map<string, Conversation>();
  for (const c of conversations) {
    const key = isPhoneConversationKey(c.contactId) ? c.contactId.replace(/[^\d+]/g, '') : c.contactId;
    const existing = byContact.get(key);
    if (!existing) {
      byContact.set(key, { ...c });
      continue;
    }
    const unread = existing.unreadCount + c.unreadCount;
    byContact.set(key, c.lastMessageAt > existing.lastMessageAt ? { ...c, unreadCount: unread } : { ...existing, unreadCount: unread });
  }
  return [...byContact.values()].sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt));
}

export function buildConversations(messages: Message[]): Conversation[] {
  const byId = new Map<string, Conversation>();
  for (const message of messages) {
    const existing = byId.get(message.conversationId);
    const preview = messagePreview(message);
    if (!existing || message.timestamp > existing.lastMessageAt) {
      byId.set(message.conversationId, {
        id: message.conversationId,
        contactId: parseConversationId(message.conversationId).contactId,
        channel: message.channel,
        lastMessagePreview: preview,
        lastMessageAt: message.timestamp,
        // The API has no per-message read flag yet: treat a conversation
        // whose latest message is inbound as unread.
        unreadCount: message.sender === 'contact' ? 1 : 0,
        lastSender: message.sender,
        hoursCaptured: Boolean(message.hoursCaptured),
      });
    }
  }
  return [...byId.values()].sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt));
}

export function mapVoicemail(api: ApiVoicemail): Voicemail {
  return {
    id: api.uid,
    contactId: api.contact_uid ?? undefined,
    phoneNumber: api.number ?? api.from_number ?? api.from ?? '',
    durationSeconds: api.duration ?? 0,
    timestamp: toIso(api.created_at),
    transcript: api.transcript ?? 'Transcript not available yet.',
    savedToATS: Boolean(api.contact_uid),
    consultantNotified: Boolean(api.read ?? api.is_read),
  };
}

/**
 * Mobile API alert (M alerts/), or null when its kind is not one of the
 * Go-Live alerts (it is then not shown). Colour comes from the alert type.
 */
export function mapMobileAlert(api: MAlert): AppAlert | null {
  const type = alertTypeOf(api.kind, api.title);
  if (!type) return null;
  return {
    id: api.uid,
    type,
    name: alertNameFromTitle(api.title),
    description: alertDetail(type, api.body),
    timestamp: toIso(api.created_at),
    isRead: Boolean(api.read),
    relatedContactId: api.contact_uid ?? undefined,
    relatedCallId: api.call_uid ?? undefined,
    mobile: true,
  };
}

export function mapAlert(api: ApiAlert): AppAlert | null {
  const type = alertTypeOf(api.kind, api.title);
  if (!type) return null;
  const payload = api.payload ?? {};
  const rawName = [payload.company_name, payload.client_name, payload.contact_name, payload.name]
    .find((v): v is string => typeof v === 'string' && v.trim().length > 0);
  return {
    id: api.uid,
    type,
    name: rawName ? displayName(rawName) : alertNameFromTitle(api.title),
    description: alertDetail(type, api.body),
    timestamp: toIso(api.created_at),
    isRead: Boolean(api.read),
    relatedContactId: api.payload?.contact_uid,
  };
}

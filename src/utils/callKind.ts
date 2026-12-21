/**
 * Call list rules (Fix 1 – Calls). Pure helpers so the rules are tested
 * without React: the five call kinds, the one-line detail text, hiding AI
 * screening calls and labelling staff numbers.
 */
export type CallKind = 'outgoing' | 'received' | 'missed' | 'no_answer' | 'voicemail';

export const CALL_KIND_LABEL: Record<CallKind, string> = {
  outgoing: 'Outgoing',
  received: 'Received',
  missed: 'Missed',
  no_answer: 'No answer',
  voicemail: 'Voicemail',
};

const KINDS = Object.keys(CALL_KIND_LABEL) as CallKind[];
const ANSWERED_STATUS = /^(answered|completed|complete|active|bridged|in[_-]?progress|connected)$/i;

export interface CallKindInput {
  /** Server direction: "inbound" or "outbound". */
  direction: string;
  /** Server outcome when it sends one: answered, missed, no_answer or voicemail. */
  outcome?: string | null;
  status?: string | null;
  durationSeconds: number;
  hasVoicemail?: boolean;
  /** True when the call is in the server's missed-calls list. */
  missed?: boolean;
}

/** The server's outcome wins; older responses are classified from what they carry. */
export function callKindFrom(input: CallKindInput): CallKind {
  const outbound = input.direction === 'outbound';
  const outcome = (input.outcome ?? '').toLowerCase();
  if (outcome === 'voicemail') return 'voicemail';
  if (outcome === 'answered') return outbound ? 'outgoing' : 'received';
  if (outcome === 'missed' || outcome === 'no_answer') return outbound ? 'no_answer' : 'missed';
  if (outbound) {
    const answered = input.durationSeconds > 0 || ANSWERED_STATUS.test(input.status ?? '');
    return answered ? 'outgoing' : 'no_answer';
  }
  if (input.hasVoicemail) return 'voicemail';
  return input.missed ? 'missed' : 'received';
}

/** Calls stored before `kind` existed (and demo data) only carry a direction. */
export function callKindOf(call: { kind?: CallKind; direction: string; hasVoicemail?: boolean }): CallKind {
  if (call.kind && KINDS.includes(call.kind)) return call.kind;
  if (call.direction === 'outgoing') return 'outgoing';
  if (call.direction === 'missed') return call.hasVoicemail ? 'voicemail' : 'missed';
  return 'received';
}

/** AI screening calls are made by the AI agent and never belong in a user's call list. */
export function isAiScreeningCall(source?: string | null): boolean {
  return (source ?? '').toLowerCase() === 'ai_screening';
}

/** The Missed tab holds inbound missed calls and outbound calls nobody answered. */
export function isUnansweredKind(kind: CallKind): boolean {
  return kind === 'missed' || kind === 'no_answer';
}

export function formatCallDuration(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/**
 * One line under the name, e.g. "Received · Candidate · 4:05". Staff numbers
 * are always "Staff", never the matched contact's type. Missed and No Answer
 * show no duration.
 */
export function callDetailLine(
  call: { kind?: CallKind; direction: string; hasVoicemail?: boolean; durationSeconds: number; isStaff?: boolean },
  contactType?: string,
): string {
  const kind = callKindOf(call);
  const parts = [CALL_KIND_LABEL[kind]];
  const type = call.isStaff ? 'Staff' : contactType;
  if (type) parts.push(type);
  if (call.durationSeconds > 0 && !isUnansweredKind(kind)) parts.push(formatCallDuration(call.durationSeconds));
  return parts.join(' · ');
}

/** Section header: TODAY / YESTERDAY / 6 DEC. */
export function callDayLabel(iso: string, now: Date = new Date()): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'EARLIER';
  const start = (value: Date) => new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();
  const days = Math.round((start(now) - start(date)) / 86400000);
  if (days === 0) return 'TODAY';
  if (days === 1) return 'YESTERDAY';
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }).toUpperCase();
}

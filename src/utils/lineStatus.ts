/**
 * Business-line status wording. Raw provider/SDK errors (e.g. "Request was
 * throttled. Expected available in 13 seconds.") are never shown to users.
 */
export type LineState = 'unavailable' | 'offline' | 'connecting' | 'online';

/** Seconds the provider asked us to wait, if the error says so. */
export function retryAfterSeconds(detail?: string | null): number | null {
  if (!detail) return null;
  const m = /available in\s+(\d+)\s*second/i.exec(detail) ?? /retry after\s+(\d+)/i.exec(detail);
  return m ? Number(m[1]) : null;
}

/**
 * Reconnect delay: the server's Retry-After when given (guide section 13,
 * 429 telephony_rate_limited), otherwise bounded exponential backoff
 * 5 s, 10 s, 20 s … capped at 60 s. Never a tight retry loop.
 */
export function reconnectDelayMs(attempt: number, retryAfter?: number | null): number {
  if (retryAfter != null && retryAfter > 0) return Math.min(retryAfter, 60) * 1000 + 500;
  return Math.min(5000 * 2 ** Math.max(0, attempt), 60000);
}

export function isThrottled(detail?: string | null): boolean {
  return Boolean(detail && /throttl|rate.?limit|too many requests|line busy|\b429\b/i.test(detail));
}

/** The line status shown at the top of Calls and Keypad. */
export function lineBadge(state: LineState, detail?: string | null): { title: string; text: string; colour: 'mint' | 'amber' | 'red' } {
  if (state === 'online') return { title: 'Connected', text: 'Ready for calls', colour: 'mint' };
  if (state === 'connecting') return { title: 'Connecting', text: 'Calls may not ring yet', colour: 'amber' };
  if (state === 'unavailable') return { title: 'Not Connected', text: 'Calling is not available here', colour: 'red' };
  return { title: 'Not Connected', text: isThrottled(detail) ? 'Line busy, retrying' : 'Calls will not ring', colour: 'red' };
}

/** Plain-English call failure message for alerts. */
export function friendlyCallError(error: unknown): string {
  const message = error instanceof Error ? error.message : '';
  if (isThrottled(message)) return 'The line is busy. Please try again in a moment.';
  if (/permission|microphone/i.test(message)) return 'CallPilot needs microphone access to make calls. Turn it on in Settings.';
  if (/not connected|connecting|offline/i.test(message)) return 'Your business line is still connecting. Please try again in a moment.';
  return 'The call could not be connected. Please try again.';
}

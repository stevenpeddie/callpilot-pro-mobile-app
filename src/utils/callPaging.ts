import type { Call } from '../types/call';

/** Next page's offset from a number or a DRF-style URL ("...?offset=50"); null at the end. */
export function nextOffset(next: unknown, offset: number, received: number): number | null {
  if (typeof next === 'number') return next;
  if (typeof next !== 'string' || !next) return null;
  const match = /[?&]offset=(\d+)/.exec(next);
  if (match) return Number(match[1]);
  return received > 0 ? offset + received : null;
}

const newestFirst = (a: Call, b: Call) => b.timestamp.localeCompare(a.timestamp);
const isLocal = (call: Call) => call.id.startsWith('call-local-');

/** Keeps the previous objects (and array) when nothing changed, so rows do not re-render. */
function reuse(existing: Call[], next: Call[]): Call[] {
  const previous = new Map(existing.map((c) => [c.id, c]));
  const list = next.map((call) => {
    const old = previous.get(call.id);
    return old && JSON.stringify(old) === JSON.stringify(call) ? old : call;
  });
  return list.length === existing.length && list.every((c, i) => c === existing[i]) ? existing : list;
}

/**
 * Puts the newest page on top of what is already loaded. `reset` means the
 * loaded calls no longer join up with the page (too old, or the page is the
 * whole history), so paging starts again after it.
 */
export function mergeLatest(existing: Call[], page: Call[], hasMore: boolean): { calls: Call[]; reset: boolean } {
  const latest = [...page].sort(newestFirst);
  const ids = new Set(latest.map((c) => c.id));
  if (!hasMore || !existing.some((c) => ids.has(c.id))) return { calls: reuse(existing, latest), reset: true };
  const oldest = latest[latest.length - 1].timestamp;
  const older = existing.filter((c) => !ids.has(c.id) && !isLocal(c) && c.timestamp <= oldest);
  return { calls: reuse(existing, [...latest, ...older]), reset: false };
}

/** Adds an older page; rows that shifted onto it from the previous page are skipped. */
export function appendOlder(existing: Call[], page: Call[]): Call[] {
  const ids = new Set(existing.map((c) => c.id));
  const added = page.filter((c) => !ids.has(c.id));
  return added.length ? [...existing, ...added].sort(newestFirst) : existing;
}

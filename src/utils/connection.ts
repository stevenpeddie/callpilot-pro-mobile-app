/**
 * Connection status strip and in-call quality warning (Connection Code pack,
 * design 22). Pure helpers so the wording and thresholds are tested.
 */

export type ConnectionKind = 'wifi' | 'mobileData' | 'wired' | 'offline';

/** Wording is fixed by the design: do not change it. */
export const OFFLINE_TEXT = {
  title: 'No Internet Connection',
  subtitle: 'Reconnecting automatically',
  tag: 'Offline',
} as const;

/** Go-Live 1: the strip is hidden while online and only appears when offline. */
export function showConnectionStrip(kind: ConnectionKind | null): boolean {
  return kind === 'offline';
}

/** Maps a NetInfo state to the strip. Unknown but connected counts as Wi-Fi. */
export function connectionKindOf(state: {
  type?: string | null;
  isConnected?: boolean | null;
  isInternetReachable?: boolean | null;
}): ConnectionKind {
  if (state.isConnected === false || state.isInternetReachable === false || state.type === 'none') {
    return 'offline';
  }
  if (state.type === 'cellular') return 'mobileData';
  if (state.type === 'ethernet') return 'wired';
  return 'wifi';
}

/** The phone came back online, or moved between Wi-Fi and 4G / 5G. */
export function shouldReconnect(previous: ConnectionKind | null, next: ConnectionKind): boolean {
  if (next === 'offline' || previous === null) return false;
  return previous !== next;
}

export interface QualityReading {
  latencyMs: number | null;
  jitterMs: number | null;
  packetLossPercent: number | null;
  mos: number | null;
  poor: boolean;
}

/** Warning thresholds from CallQualityMonitor in the pack. */
export const QUALITY_LIMITS = { maxJitterMs: 30, maxLatencyMs: 300, maxPacketLoss: 2, minMos: 3.5 };

interface MetricsLike {
  jitter?: number | null;
  rtt?: number | null;
  mos?: number | null;
  quality?: string | null;
  inboundAudio?: Record<string, unknown> | null;
}

/** Packet loss is not a direct field: worked out from inbound audio stats. */
export function packetLossPercent(inbound: Record<string, unknown> | null | undefined): number | null {
  if (!inbound) return null;
  const lost = Number(inbound.packetsLost);
  const received = Number(inbound.packetsReceived);
  if (!Number.isFinite(lost) || !Number.isFinite(received) || lost + received <= 0) return null;
  return Math.round((Math.max(0, lost) / (Math.max(0, lost) + received)) * 1000) / 10;
}

export function readQuality(metrics: MetricsLike): QualityReading {
  const latencyMs = metrics.rtt != null ? Math.round(metrics.rtt * 1000) : null;
  const jitterMs = metrics.jitter != null ? Math.round(metrics.jitter * 1000) : null;
  const loss = packetLossPercent(metrics.inboundAudio);
  const mos = metrics.mos ?? null;
  const poor =
    metrics.quality === 'poor' ||
    metrics.quality === 'bad' ||
    (jitterMs ?? 0) > QUALITY_LIMITS.maxJitterMs ||
    (latencyMs ?? 0) > QUALITY_LIMITS.maxLatencyMs ||
    (loss ?? 0) > QUALITY_LIMITS.maxPacketLoss ||
    (mos != null && mos > 0 && mos < QUALITY_LIMITS.minMos);
  return { latencyMs, jitterMs, packetLossPercent: loss, mos, poor };
}

/**
 * Shows "Poor Connection" only after ~4 s of bad readings, and clears it after
 * ~2 s of good ones, so it never flickers. The SDK samples every 200 ms.
 */
export class QualityWarning {
  private poorSince: number | null = null;
  private goodSince: number | null = null;
  showing = false;
  private readonly warnAfterMs: number;
  private readonly clearAfterMs: number;

  constructor(warnAfterMs = 4000, clearAfterMs = 2000) {
    this.warnAfterMs = warnAfterMs;
    this.clearAfterMs = clearAfterMs;
  }

  /** Returns true when `showing` changed. */
  update(poor: boolean, now: number): boolean {
    const before = this.showing;
    if (poor) {
      this.goodSince = null;
      this.poorSince ??= now;
      if (now - this.poorSince >= this.warnAfterMs) this.showing = true;
    } else {
      this.poorSince = null;
      this.goodSince ??= now;
      if (now - this.goodSince >= this.clearAfterMs) this.showing = false;
    }
    return before !== this.showing;
  }

  reset() {
    this.poorSince = null;
    this.goodSince = null;
    this.showing = false;
  }
}

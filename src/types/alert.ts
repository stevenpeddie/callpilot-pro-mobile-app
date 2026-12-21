import type { AlertType } from '../utils/alertMeta';

export type { AlertType };

export interface AppAlert {
  id: string;
  /** Go-Live pack alert type: decides the diamond colour and title. */
  type: AlertType;
  /** Company / person the alert is about: "New Order · Northfield Quarries". */
  name?: string;
  /** Detail line, e.g. "2 Plant Operators · Mon". */
  description: string;
  /** Duplicates folded into this row (all are marked read together). */
  mergedIds?: string[];
  timestamp: string;
  isRead?: boolean;
  /** The record "Open" goes to. */
  relatedContactId?: string;
  relatedCallId?: string;
  /** Mobile API alert: read via POST …/open/. */
  mobile?: boolean;
}

export type AlertScope = 'team' | 'mine';

export interface AlertPref {
  inApp: boolean;
  push: boolean;
  scope: AlertScope;
}

/** Per-user alert settings (pack contract S2, PATCH me/alert-settings/). */
export interface AlertSettings {
  prefs: Record<AlertType, AlertPref>;
  /** "HH:MM"; days 1 = Mon … 7 = Sun. */
  quietHours: { on: boolean; from: string; to: string; days: number[] };
  lockedByAdmin: AlertType[];
}

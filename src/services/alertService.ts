import AsyncStorage from '@react-native-async-storage/async-storage';
import { AlertPref, AlertSettings, AlertType, AppAlert } from '../types';
import type { AlertsPage } from './mobileApi';
import { mockAlerts } from '../data/mockAlerts';
import { ApiError, apiRequest, jigsaw } from './api';
import { mobileApi } from './mobileApi';
import { SERVICE_MODE, mockDelay } from './config';
import { ApiAlert, mapAlert, mapMobileAlert } from './mappers';
import { LOCKED_ALERT_TYPES, opensARecord, tidyAlerts } from '../utils/alertMeta';

const SETTINGS_PATH = '/jigsaw/mobile/me/alert-settings/';
const LOCAL_SETTINGS_KEY = 'callpilot.alert-settings';

/** Pack defaults (server/alerts/alertSettings.ts DEFAULTS). */
export const DEFAULT_ALERT_SETTINGS: AlertSettings = {
  prefs: {
    new_order: { inApp: true, push: true, scope: 'team' },
    new_booking: { inApp: true, push: true, scope: 'team' },
    new_enquiry: { inApp: true, push: true, scope: 'team' },
    tob_request: { inApp: true, push: true, scope: 'team' },
    rates_quote_request: { inApp: true, push: true, scope: 'team' },
    jobadder_save_failed: { inApp: true, push: true, scope: 'mine' },
  },
  quietHours: { on: false, from: '18:00', to: '08:00', days: [1, 2, 3, 4, 5, 6, 7] },
  lockedByAdmin: LOCKED_ALERT_TYPES,
};

export interface AlertSettingsPatch {
  prefs?: Partial<Record<AlertType, Partial<AlertPref>>>;
  quietHours?: Partial<AlertSettings['quietHours']>;
}

/** Where settings live: the server, or this phone while the endpoint is not deployed. */
export type AlertSettingsSource = 'server' | 'local';

function notDeployed(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 404 || error.status === 403 || error.status === 405);
}

/** Server/local values over the defaults, so a missing type never breaks the screen. */
function withDefaults(raw?: Partial<AlertSettings> | null): AlertSettings {
  const prefs = { ...DEFAULT_ALERT_SETTINGS.prefs };
  for (const type of Object.keys(prefs) as AlertType[]) {
    prefs[type] = { ...prefs[type], ...raw?.prefs?.[type] };
  }
  return {
    prefs,
    quietHours: { ...DEFAULT_ALERT_SETTINGS.quietHours, ...raw?.quietHours },
    lockedByAdmin: raw?.lockedByAdmin ?? DEFAULT_ALERT_SETTINGS.lockedByAdmin,
  };
}

async function readLocalSettings(): Promise<AlertSettings> {
  try {
    const raw = await AsyncStorage.getItem(LOCAL_SETTINGS_KEY);
    return withDefaults(raw ? (JSON.parse(raw) as Partial<AlertSettings>) : null);
  } catch {
    return withDefaults(null);
  }
}

function writeLocalSettings(settings: AlertSettings): Promise<void> {
  return AsyncStorage.setItem(LOCAL_SETTINGS_KEY, JSON.stringify(settings)).catch(() => undefined);
}

const liveAlertService = {
  async getAlerts(): Promise<AppAlert[]> {
    // Mobile alerts (guide section 12): offset pages, up to 4 pages.
    // Kinds that are not Go-Live alerts map to null and are dropped.
    try {
      const all: AppAlert[] = [];
      let offset: number | null = 0;
      for (let page = 0; offset !== null && page < 4; page += 1) {
        const data: AlertsPage = await mobileApi.alerts(offset);
        all.push(...(data.results ?? []).map(mapMobileAlert).filter((a): a is AppAlert => a !== null));
        offset = typeof data.next === 'number' ? data.next : null;
      }
      return tidyAlerts(all.filter(opensARecord));
    } catch (error) {
      if (!notDeployed(error)) throw error;
    }
    const data = await jigsaw<{ results: ApiAlert[] }>('alerts/?limit=200');
    return tidyAlerts((data.results ?? []).map(mapAlert).filter((a): a is AppAlert => a !== null && opensARecord(a)));
  },

  /** Legacy alert: mark read. */
  async dismissAlert(id: string): Promise<void> {
    await jigsaw('alerts/', 'PATCH', { uid: id, read: true });
  },

  /** Mobile alert opened: server marks it read and returns it. */
  async openAlert(id: string): Promise<void> {
    await mobileApi.openAlert(id);
  },

  /** One request for "Mark all read" (mobile API). */
  async markAllRead(): Promise<void> {
    await mobileApi.markAllAlertsRead();
  },

  /**
   * GET me/alert-settings/ (pack contract S2). Until the server has the
   * endpoint (404), settings are kept on this phone.
   */
  async getSettings(): Promise<{ settings: AlertSettings; source: AlertSettingsSource }> {
    try {
      const settings = withDefaults(await apiRequest<Partial<AlertSettings>>(SETTINGS_PATH));
      void writeLocalSettings(settings);
      return { settings, source: 'server' };
    } catch (error) {
      if (!notDeployed(error)) throw error;
      return { settings: await readLocalSettings(), source: 'local' };
    }
  },

  /**
   * PATCH me/alert-settings/ with the change; the full result is cached on
   * the phone. Returns 'local' when the endpoint is not deployed.
   */
  async saveSettings(
    patch: AlertSettingsPatch,
    next: AlertSettings,
    source: AlertSettingsSource,
  ): Promise<{ settings: AlertSettings; source: AlertSettingsSource }> {
    if (source === 'server') {
      try {
        const settings = withDefaults(
          await apiRequest<Partial<AlertSettings>>(SETTINGS_PATH, { method: 'PATCH', body: patch }),
        );
        void writeLocalSettings(settings);
        return { settings, source: 'server' };
      } catch (error) {
        if (!notDeployed(error)) throw error;
      }
    }
    await writeLocalSettings(next);
    return { settings: next, source: 'local' };
  },
};

const mockAlertService: typeof liveAlertService = {
  async getAlerts() {
    await mockDelay();
    return tidyAlerts(mockAlerts);
  },
  async dismissAlert() {
    await mockDelay(250);
  },
  async openAlert() {},
  async markAllRead() {},
  async getSettings() {
    return { settings: await readLocalSettings(), source: 'local' };
  },
  async saveSettings(_patch, next) {
    await writeLocalSettings(next);
    return { settings: next, source: 'local' };
  },
};

export const alertService = SERVICE_MODE === 'live' ? liveAlertService : mockAlertService;

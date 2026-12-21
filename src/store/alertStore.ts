import { create } from 'zustand';
import { AlertPref, AlertSettings, AlertType, AppAlert } from '../types';
import {
  alertService,
  AlertSettingsPatch,
  AlertSettingsSource,
  DEFAULT_ALERT_SETTINGS,
} from '../services/alertService';

type LoadStatus = 'idle' | 'loading' | 'ready' | 'error';

interface AlertState {
  status: LoadStatus;
  alerts: AppAlert[];

  /** Alert Settings: In App / Phone per type, scope, Quiet Hours. */
  settings: AlertSettings;
  settingsStatus: LoadStatus;
  /** 'local' while the server has no me/alert-settings/ endpoint. */
  settingsSource: AlertSettingsSource;

  load: () => Promise<void>;
  /** Marks read (and its merged duplicates) but keeps it in the list. */
  markAlertRead: (id: string) => void;
  /** One "Mark all read" at the top of Alerts. */
  markAllRead: () => void;

  loadSettings: () => Promise<void>;
  updatePref: (type: AlertType, change: Partial<AlertPref>) => void;
  setQuietHours: (on: boolean) => void;
}

export const useAlertStore = create<AlertState>((set, get) => ({
  status: 'idle',
  alerts: [],
  settings: DEFAULT_ALERT_SETTINGS,
  settingsStatus: 'idle',
  settingsSource: 'server',

  load: async () => {
    if (get().status === 'loading') return;
    set({ status: get().status === 'ready' ? 'ready' : 'loading' });
    try {
      const alerts = await alertService.getAlerts();
      set({ alerts, status: 'ready' });
    } catch {
      if (get().status !== 'ready') set({ status: 'error' });
    }
  },

  markAlertRead: (id) => {
    const alert = get().alerts.find((a) => a.id === id);
    if (!alert || alert.isRead) return;
    set((s) => ({
      alerts: s.alerts.map((a) => (a.id === id ? { ...a, isRead: true } : a)),
    }));
    for (const uid of alert.mergedIds ?? [id]) {
      void (alert.mobile ? alertService.openAlert(uid) : alertService.dismissAlert(uid)).catch(() => undefined);
    }
  },

  markAllRead: () => {
    const unread = get().alerts.filter((a) => !a.isRead);
    if (!unread.length) return;
    set((s) => ({ alerts: s.alerts.map((a) => ({ ...a, isRead: true })) }));
    if (unread.some((a) => a.mobile)) {
      void alertService.markAllRead().catch(() => undefined);
      return;
    }
    for (const a of unread) {
      for (const uid of a.mergedIds ?? [a.id]) void alertService.dismissAlert(uid).catch(() => undefined);
    }
  },

  loadSettings: async () => {
    if (get().settingsStatus === 'loading') return;
    set({ settingsStatus: get().settingsStatus === 'ready' ? 'ready' : 'loading' });
    try {
      const { settings, source } = await alertService.getSettings();
      set({ settings, settingsSource: source, settingsStatus: 'ready' });
    } catch {
      if (get().settingsStatus !== 'ready') set({ settingsStatus: 'error' });
    }
  },

  updatePref: (type, change) => {
    const { settings } = get();
    // Locked alerts (Not Saved To CRM / ATS) cannot be switched off.
    if (settings.lockedByAdmin.includes(type) && (change.inApp === false || change.push === false)) return;
    save(set, get, { prefs: { [type]: change } }, {
      ...settings,
      prefs: { ...settings.prefs, [type]: { ...settings.prefs[type], ...change } },
    });
  },

  setQuietHours: (on) => {
    const { settings } = get();
    save(set, get, { quietHours: { on } }, { ...settings, quietHours: { ...settings.quietHours, on } });
  },
}));

type SetState = (partial: Partial<AlertState>) => void;

/** Shows the change at once; puts it back if the server refuses it. */
function save(set: SetState, get: () => AlertState, patch: AlertSettingsPatch, next: AlertSettings) {
  const previous = get().settings;
  set({ settings: next });
  void alertService
    .saveSettings(patch, next, get().settingsSource)
    .then(({ settings, source }) => {
      // A newer change may have been made while this one was saving.
      if (get().settings === next) set({ settings, settingsSource: source });
      else set({ settingsSource: source });
    })
    .catch(() => {
      if (get().settings === next) set({ settings: previous });
    });
}

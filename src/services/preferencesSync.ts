import { readAppearance, writeAppearance } from '../theme/appearance';
import { useSettingsStore } from '../store/settingsStore';
import { SERVICE_MODE } from './config';
import { mobileApi, type Preferences } from './mobileApi';

/**
 * Appearance, sounds and haptics follow the user across devices
 * (M preferences/, guide section 11). The server copy wins on sign-in;
 * local changes are PATCHed straight away. Appearance from the server is
 * stored and applies on the next launch (colours are fixed per session),
 * so the app never restarts by itself.
 */
export async function pullPreferences(): Promise<Preferences | undefined> {
  if (SERVICE_MODE !== 'live') return undefined;
  try {
    const prefs = await mobileApi.preferences();
    useSettingsStore.setState({ soundsEnabled: prefs.sounds, hapticsEnabled: prefs.haptics });
    if (prefs.appearance && prefs.appearance !== readAppearance()) writeAppearance(prefs.appearance);
    return prefs;
  } catch {
    return undefined;
  }
}

/** Saves run one at a time, so quick changes reach the server in order. */
let pushes: Promise<void> = Promise.resolve();

/** Settles when the server has answered; never rejects. */
export function pushPreferences(patch: Partial<Pick<Preferences, 'appearance' | 'sounds' | 'haptics'>>): Promise<void> {
  if (SERVICE_MODE !== 'live') return Promise.resolve();
  pushes = pushes.then(() => mobileApi.updatePreferences(patch)).then(() => undefined, () => undefined);
  return pushes;
}

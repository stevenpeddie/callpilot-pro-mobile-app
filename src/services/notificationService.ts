import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Platform } from 'react-native';
import { nativeCallPush, iosCallPush } from '../../modules/callpilot-keepalive/src';
import { ApiError, apiRequest, tokenStore } from './api';
import { usesNativeCallPush } from './mobileSession';
import { SERVICE_MODE } from './config';

const supported = Platform.OS !== 'web';
if (supported) {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
  });
}

let prepared: Promise<boolean> | null = null;
let tokenListener: { remove(): void } | null = null;
let voipListener: { remove(): void } | null = null;
let registrationPromise: Promise<RemotePushStatus> | null = null;
let generation = 0;
let currentStatus: RemotePushStatus = { ready: false, detail: 'Mobile push has not been registered.' };

export interface RemotePushStatus {
  /** Everything the server needs to ring this phone and to stop it ringing is registered. */
  ready: boolean;
  detail?: string;
  /** The server rings this phone by push, even while `ready` is false for another reason. */
  ringsByPush?: boolean;
}

let statusListener: ((status: RemotePushStatus) => void) | null = null;
function setStatus(status: RemotePushStatus) {
  currentStatus = status;
  statusListener?.(status);
}

async function prepareChannels(): Promise<void> {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('communications', {
      name: 'Calls & messages', importance: AndroidImportance.MAX, vibrationPattern: [0, 250, 250, 250],
    });
    // Must match CallPilot's ordinary message/alert FCM notification payload.
    await Notifications.setNotificationChannelAsync('business-alerts', {
      name: 'Business messages & alerts', importance: AndroidImportance.HIGH, sound: 'default',
    });
  }
}

async function prepare(): Promise<boolean> {
  if (!supported) return false;
  await prepareChannels();
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  if (current.status === 'denied' || !current.canAskAgain) return false;
  return (await Notifications.requestPermissionsAsync()).granted;
}

function sameSession(binding: { deviceUid: string | null; organizationUid: string | null }): boolean {
  const current = tokenStore.getSession();
  return tokenStore.hasSession() && current.deviceUid === binding.deviceUid && current.organizationUid === binding.organizationUid;
}

async function registerToken(token: string, expectedGeneration: number): Promise<RemotePushStatus> {
  const binding = tokenStore.getSession();
  if (!binding.deviceUid || !binding.organizationUid) {
    return { ready: false, detail: 'Sign out and sign in with your emailed verification code to enable calls while CallPilot is closed.' };
  }
  if (!nativeCallPush.available) {
    return { ready: false, detail: 'Install the updated native CallPilot build to enable incoming call push.' };
  }
  // Establish nonsecret native identity before the server can target this phone.
  nativeCallPush.configureSession(binding.deviceUid, binding.organizationUid);
  try {
    const voip = Platform.OS === 'ios' ? await iosCallPush.token() : null;
    if (generation !== expectedGeneration || !sameSession(binding)) return { ready: false, detail: 'The mobile session changed.' };
    if (Platform.OS === 'ios' && !voip) throw new Error('iPhone call push token is not available yet. Check the signed build and Apple push capability.');
    const result = await apiRequest<{ fcm_registered?: boolean; voip_registered?: boolean; apns_registered?: boolean }>(`/jigsaw/devices/${encodeURIComponent(binding.deviceUid)}/native-push/`, {
      method: 'POST', body: Platform.OS === 'ios' ? { apns_token: token, voip_token: voip, environment: iosCallPush.environment() } : { fcm_token: token },
    });
    if (generation !== expectedGeneration || !sameSession(binding)) return { ready: false, detail: 'The mobile session changed during push registration.' };
    if (Platform.OS === 'ios' ? !result.voip_registered : !result.fcm_registered) throw new Error('The server did not confirm this phone’s incoming call registration.');
    if (Platform.OS === 'ios' && !result.apns_registered) {
      return { ready: false, ringsByPush: true, detail: 'Calls can ring, but this iPhone’s notification token is not registered, so a cancelled call may keep ringing.' };
    }
    return { ready: true, ringsByPush: true };
  } catch (error) {
    if (generation === expectedGeneration && (!tokenStore.hasSession() || error instanceof ApiError && [401, 403].includes(error.status))) nativeCallPush.clearSession();
    return { ready: false, detail: error instanceof Error ? error.message : 'Could not register this phone for incoming call push.' };
  }
}

export const notificationService = {
  ensureReady(): Promise<boolean> {
    prepared ??= prepare().catch(() => false);
    return prepared;
  },

  getRemotePushStatus(): RemotePushStatus { return currentStatus; },

  /** Told about every change, including after Apple or Google replaces a token. */
  setStatusListener(listener: ((status: RemotePushStatus) => void) | null): void { statusListener = listener; },

  /** Register PushKit/APNs on iPhone or FCM on Android after sign-in and resume. */
  registerRemotePush(): Promise<RemotePushStatus> {
    if (!usesNativeCallPush || SERVICE_MODE !== 'live') return Promise.resolve({ ready: false, detail: 'Incoming call push requires an installed native build.' });
    if (registrationPromise) return registrationPromise;
    const expectedGeneration = generation;
    const pending = (async () => {
      if (!tokenStore.isDeviceBound()) return { ready: false, detail: 'Sign out and sign in with your emailed verification code to enable calls while CallPilot is closed.' };
      await prepareChannels();
      const permission = await Notifications.getPermissionsAsync();
      // Settings can change while the app is closed. Recheck the OS instead of
      // trusting a cached denied result, and never repeatedly prompt on resume.
      const alertsAllowed = permission.granted || (permission.status !== 'denied' && await notificationService.ensureReady());
      if (!alertsAllowed && Platform.OS === 'android') return { ready: false, detail: 'Allow CallPilot notifications in your phone settings to receive incoming call alerts.' };
      try {
        if (!tokenListener) {
          tokenListener = Notifications.addPushTokenListener((value) => {
            if (value.type !== Platform.OS || typeof value.data !== 'string' || !tokenStore.isDeviceBound()) return;
            const rotationGeneration = generation;
            void registerToken(value.data, rotationGeneration).then((status) => {
              if (generation === rotationGeneration) setStatus(status);
            });
          });
        }
        if (Platform.OS === 'ios' && !voipListener) voipListener = iosCallPush.onToken(() => { void notificationService.registerRemotePush(); });
        // iOS issues this token even when alerts are blocked; it also carries call cancellations.
        // Without it calls can still ring, so the call token is registered either way.
        const token = await Notifications.getDevicePushTokenAsync().catch((error: unknown) => {
          if (Platform.OS === 'ios') return { type: 'ios' as const, data: '' };
          throw error;
        });
        if (generation !== expectedGeneration) return { ready: false, detail: 'The mobile session changed.' };
        if (Platform.OS === 'ios' && !token.data) return await registerToken('', expectedGeneration);
        if (token.type !== Platform.OS || typeof token.data !== 'string' || !token.data) throw new Error(Platform.OS === 'ios' ? 'Apple returned an unusable notification token.' : 'Firebase did not return an Android device token. Check this build’s Firebase configuration.');
        if (generation !== expectedGeneration) return { ready: false, detail: 'The mobile session changed.' };
        return await registerToken(token.data, expectedGeneration);
      } catch (error) {
        return { ready: false, detail: error instanceof Error ? error.message : 'Firebase registration failed.' };
      }
    })().catch((error): RemotePushStatus => ({ ready: false, detail: error instanceof Error ? error.message : 'Could not prepare Android notifications.' })).then((status) => {
      if (generation === expectedGeneration) setStatus(status);
      return status;
    }).finally(() => { if (registrationPromise === pending) registrationPromise = null; });
    registrationPromise = pending;
    return pending;
  },

  /** Clear local eligibility immediately; remote revocation is handled at logout. */
  stopRemotePush(): void {
    generation += 1;
    registrationPromise = null;
    tokenListener?.remove();
    tokenListener = null;
    voipListener?.remove(); voipListener = null;
    nativeCallPush.clearSession();
    currentStatus = { ready: false, detail: 'This phone is signed out of incoming call push.' };
  },

  async notify(title: string, body: string, url: string): Promise<void> {
    if (!(await notificationService.ensureReady())) return;
    try {
      await Notifications.scheduleNotificationAsync({ content: { title, body, data: { url } }, trigger: null });
    } catch { /* Local notifications must not break synchronization. */ }
  },
};

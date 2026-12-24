import { Platform } from 'react-native';

/**
 * Android call-lifecycle foreground support and native incoming-call alerts.
 * Incoming wake-up is handled by nativeCallPush/FCM, not an idle socket service.
 * No-ops on iOS/web and when the native module is missing (Expo Go).
 */
interface NativeKeepAlive {
  start(title: string, body: string): void;
  stop(): void;
  showIncomingCall(caller: string, detail: string): void;
  clearIncomingCall(): void;
  startRinging(): void;
  stopRinging(): void;
  setShowOverLockScreen(on: boolean): void;
  isIgnoringBatteryOptimizations(): boolean;
  requestIgnoreBatteryOptimizations(): void;
}

let native: NativeKeepAlive | null = null;
if (Platform.OS === 'android' || Platform.OS === 'ios') {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    native = require('expo-modules-core').requireNativeModule('CallPilotKeepAlive') as NativeKeepAlive;
  } catch {
    native = null;
  }
}

const safe = <T>(fn: () => T, fallback: T): T => {
  try {
    return native ? fn() : fallback;
  } catch {
    return fallback;
  }
};

export const keepAlive = {
  available: native !== null,
  start: (title = 'CallPilot', body = 'Call in progress') =>
    safe(() => native!.start(title, body), undefined),
  stop: () => safe(() => native!.stop(), undefined),
  showIncomingCall: (caller: string, detail: string) =>
    safe(() => native!.showIncomingCall(caller, detail), undefined),
  clearIncomingCall: () => safe(() => native!.clearIncomingCall(), undefined),
  /** Loud ringtone + vibration; returns false when the native ringer is missing. */
  startRinging: () => safe(() => (native!.startRinging(), true), false),
  stopRinging: () => safe(() => native!.stopRinging(), undefined),
  setShowOverLockScreen: (on: boolean) => safe(() => native!.setShowOverLockScreen(on), undefined),
  isIgnoringBatteryOptimizations: () => safe(() => native!.isIgnoringBatteryOptimizations(), true),
  requestIgnoreBatteryOptimizations: () =>
    safe(() => native!.requestIgnoreBatteryOptimizations(), undefined),
};

/** Nonsecret server-push invitation; fetch authenticated call details before connect. */
export interface PendingNativeInvitation {
  call_uuid: string;
  organization_uid: string;
  expires_at: string;
  action: 'open' | 'answer' | 'decline';
  /** Active call end actions may occur after the original ringing deadline. */
  call_active?: boolean;
}

export interface NativePushDiagnostics {
  session_configured: boolean;
  notifications_enabled: boolean;
  full_screen_intent_allowed: boolean;
  native_push_version?: number;
  /** Present when this APK stops ringing natively on a server cancellation push. */
  call_cancel_supported?: boolean;
  incoming_channel_enabled?: boolean;
  last_call_push_at?: number;
  last_call_push_stage?: string;
}

interface NativeCallPushModule {
  configureSession(deviceUid: string, organizationUid: string): void;
  clearSession(): void;
  getPendingInvitation(): PendingNativeInvitation | null;
  clearInvitation(callUuid: string): void;
  markCallActive(callUuid: string): void;
  endCall(callUuid: string): void;
  getPushDiagnostics(): NativePushDiagnostics;
  openFullScreenIntentSettings?(): void;
  addListener(event: 'onIncomingCallInvitation', callback: (invitation: PendingNativeInvitation) => void): { remove(): void };
  addListener(event: 'onIncomingCallCancelled', callback: (value: { call_uuid?: unknown }) => void): { remove(): void };
}

const candidate = native as unknown as NativeCallPushModule | null;
interface IosCallModule {
  configureSession(deviceUid: string, organizationUid: string): void;
  clearSession(): void;
  getPendingInvitation(): PendingNativeInvitation | null;
  getPushToken(): Promise<string | null>;
  getApnsEnvironment(): 'sandbox' | 'production';
  updateCall(uuid: string, name: string, number: string, whatsapp: boolean): void;
  answerCall(uuid: string): void;
  callConnected(uuid: string): void;
  endCall(uuid: string, reason: string): void;
  addListener(name: string, callback: (value: Record<string, unknown>) => void): { remove(): void };
}
const ios = Platform.OS === 'ios' ? native as unknown as IosCallModule | null : null;
const iosAdapter: NativeCallPushModule | null = ios ? {
  configureSession: (deviceUid, organizationUid) => ios.configureSession(deviceUid, organizationUid),
  clearSession: () => ios.clearSession(),
  getPendingInvitation: () => ios.getPendingInvitation(),
  clearInvitation: uid => ios.endCall(uid, 'remote'),
  markCallActive: uid => ios.callConnected(uid),
  endCall: uid => ios.endCall(uid, 'remote'),
  getPushDiagnostics: () => ({ session_configured: true, notifications_enabled: true, full_screen_intent_allowed: true }),
  addListener: ((event: string, callback: (value: never) => void) => {
    if (event === 'onIncomingCallCancelled') return ios.addListener('onCallCancelled', value => callback(value as never));
    const receive = (value: Record<string, unknown>) => {
      if (value.action === 'mute' || value.action === 'dtmf') return;
      let invitation: PendingNativeInvitation | null = null;
      try { invitation = typeof value.push === 'string' ? JSON.parse(value.push) : ios.getPendingInvitation(); } catch { return; }
      if (!invitation || typeof value.call_uuid === 'string' && value.call_uuid.toLowerCase() !== invitation.call_uuid.toLowerCase()) return;
      const action = value.action === 'answer' ? 'answer' : value.action === 'end' ? 'decline' : 'open';
      callback({ ...invitation, action } as never);
    };
    const push = ios.addListener('onCallPush', receive), action = ios.addListener('onCallAction', receive);
    return { remove() { push.remove(); action.remove(); } };
  }) as NativeCallPushModule['addListener'],
} : null;
const pushNative = Platform.OS === 'ios' ? iosAdapter : candidate && typeof candidate.configureSession === 'function' ? candidate : null;

export const iosCallPush = {
  token: () => ios?.getPushToken() ?? Promise.resolve(null),
  environment: () => ios?.getApnsEnvironment() ?? 'production',
  onToken: (callback: () => void) => ios?.addListener('onVoipToken', callback) ?? { remove() {} },
  answer: (uid: string) => ios?.answerCall(uid),
  update: (uid: string, name: string, number: string, whatsapp: boolean) => ios?.updateCall(uid, name, number, whatsapp),
};

export const nativeCallPush = {
  available: pushNative !== null && typeof pushNative.configureSession === 'function',
  configureSession(deviceUid: string, organizationUid: string): void {
    pushNative?.configureSession(deviceUid, organizationUid);
  },
  clearSession(): void { pushNative?.clearSession(); },
  getPendingInvitation(): PendingNativeInvitation | null {
    return pushNative?.getPendingInvitation() ?? null;
  },
  clearInvitation(callUuid: string): void { pushNative?.clearInvitation(callUuid); },
  markCallActive(callUuid: string): void { pushNative?.markCallActive(callUuid); },
  endCall(callUuid: string): void { pushNative?.endCall(callUuid); },
  getDiagnostics(): NativePushDiagnostics | null { return Platform.OS === 'ios' ? null : pushNative?.getPushDiagnostics() ?? null; },
  /** Android 14+: false when calls cannot ring over the lock screen. */
  fullScreenCallsAllowed(): boolean {
    try {
      const d = pushNative?.getPushDiagnostics() as Record<string, unknown> | undefined;
      return d?.full_screen_intent_allowed !== false;
    } catch {
      return true;
    }
  },
  openFullScreenIntentSettings(): void {
    try { pushNative?.openFullScreenIntentSettings?.(); } catch { /* settings unavailable */ }
  },
  addInviteListener(callback: (invitation: PendingNativeInvitation) => void): { remove(): void } {
    return pushNative?.addListener('onIncomingCallInvitation', callback) ?? { remove() {} };
  },
  /**
   * The native receiver has already stopped its own ringing. This only tells a
   * running screen to re-read authenticated call state; it is not proof.
   */
  addCancelListener(callback: (callUuid: string) => void): { remove(): void } {
    try {
      return pushNative?.addListener('onIncomingCallCancelled', (value) => {
        if (typeof value?.call_uuid === 'string') callback(value.call_uuid);
      }) ?? { remove() {} };
    } catch {
      // An APK built before cancellation support does not declare this event.
      return { remove() {} };
    }
  },
};

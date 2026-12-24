import { callExtrasService } from '../services/callExtrasService';
import { feedback } from '../services/feedback';
import type { QualityReading } from '../utils/connection';
import { Alert, AppState, Platform } from 'react-native';
import { keepAlive } from '../../modules/callpilot-keepalive/src';
import { create } from 'zustand';
import {
  ActiveCall,
  Call,
  Contact,
  Voicemail,
} from '../types';
import { callHistoryCache } from '../services/callHistoryCache';
import { callService } from '../services/callService';
import {
  CallChannel,
  clearCallIdentity,
  IncomingCallInfo,
  nativeVoipService,
  prefetchCallIdentity,
  usesWebVoipEngine,
  VoipCallPhase,
  VoipEngine,
  VoipStatus,
  voipSupported,
} from '../services/voipService';
import { webVoipService } from '../services/webVoipService';
import { mobileCallService } from '../services/mobileCallService';
import { notificationService } from '../services/notificationService';

import { contactSubtitle } from '../utils/contactDisplay';
import { appendOlder, mergeLatest } from '../utils/callPaging';
import { formatUk } from '../utils/formatPhone';

/** Expo Go and web have no native WebRTC SDK, so they use the browser-SDK bridge. */
const voipService: VoipEngine = usesWebVoipEngine ? webVoipService : nativeVoipService;

type LoadStatus = 'idle' | 'loading' | 'ready' | 'error';

interface StartCallInput {
  phoneNumber: string;
  contact?: Contact | null;
  /** 'whatsapp': business-initiated WhatsApp call (permission required). */
  channel?: CallChannel;
}

interface IncomingCallState {
  phoneNumber: string;
  displayName: string;
  callUuid?: string;
  voiceCallUid?: string;
}

export interface EndedCallRef {
  /** Server call uid when known (mobile invitations); else looked up by number. */
  serverUid: string | null;
  phoneNumber: string;
  contactId?: string;
  displayName: string;
  durationSeconds: number;
  endedAt: number;
}

interface CallState {
  status: LoadStatus;
  calls: Call[];
  voicemails: Voicemail[];
  /** Contacts embedded in the live call feed, keyed by contact id. */
  callContacts: Record<string, Contact>;

  /** Telnyx registration state ('unavailable' = simulated calls only). */
  voipStatus: VoipStatus;
  voipDetail?: string;
  /** Live call quality (latency, jitter, packet loss) for the current call. */
  callQuality: QualityReading | null;
  /** Amber "Poor Connection" warning in the In Call screen. */
  poorConnection: boolean;
  /** Network came back or switched: reconnect the line now (signed in only). */
  reconnectVoip: () => void;
  /**
   * Gets the line ready ahead of the first call (app open, reconnect): the
   * VoIP client logged in and the caller identity fetched, so one tap dials
   * at once.
   */
  warmLine: () => void;

  activeCall: ActiveCall | null;
  /** Live Telnyx call phase; null for simulated calls. */
  callPhase: VoipCallPhase | null;
  /** True when the active call runs over Telnyx (not simulated). */
  isLiveCall: boolean;
  incomingCall: IncomingCallState | null;
  activeMobileCallUuid: string | null;
  /** Actual call record, distinct from a transfer invitation’s native identity. */
  activeServerCallUid: string | null;
  /** The call that just ended, for the outcome sheet (cleared once shown). */
  lastEndedCall: EndedCallRef | null;
  clearLastEndedCall: () => void;
  pushReady: boolean;
  pushDetail?: string;

  isMuted: boolean;
  isOnHold: boolean;
  isSpeakerOn: boolean;
  callNotes: string[];

  dialedNumber: string;

  /** Offset of the next older page; null when everything is loaded. */
  nextCallsOffset: number | null;
  loadingMoreCalls: boolean;
  loadMoreCallsError: string;

  /** Shows the saved calls, then refreshes the newest page in the background. */
  load: () => Promise<void>;
  loadMoreCalls: () => Promise<void>;
  /** Owners and administrators: removes one call, or every call with its number, for everyone. */
  deleteCalls: (callId: string, scope: 'call' | 'number') => Promise<void>;
  /** Forgets this account's call history, in memory and on the phone. */
  resetHistory: () => void;
  markVoicemailRead: (id: string) => void;

  /** Connects the VoIP client (after sign-in). */
  initVoip: () => void;
  /** Tears the VoIP client down (on sign-out). */
  shutdownVoip: () => void;

  /** Starts a call — real when the phone is online, simulated otherwise. */
  startCall: (input: StartCallInput) => Promise<void>;
  answerIncoming: () => Promise<void>;
  declineIncoming: () => void;
  endCall: () => void;

  toggleMute: () => void;
  toggleHold: () => void;
  toggleSpeaker: () => void;
  sendDtmf: (digit: string) => void;
  addCallNote: (note: string) => void;

  appendDigit: (digit: string) => void;
  deleteDigit: () => void;
  clearDialedNumber: () => void;
}

function buildActiveCall(
  phoneNumber: string,
  contact?: Contact | null,
  displayNameOverride?: string,
): ActiveCall {
  const displayName = displayNameOverride || contact?.name || formatUk(phoneNumber);
  return {
    contactId: contact?.id,
    phoneNumber,
    displayName,
    displaySubtitle: contact ? contactSubtitle(contact) : 'Not in ATS',
    startedAt: Date.now(),
    isRecording: true,
  };
}

/** One signaling client per signed-in UI session; FCM owns cold receiving. */
let voipInitialised = false;
/** Bumped whenever a call ends, so a call still being placed knows it was ended. */
let callGeneration = 0;
/** True once the current call has connected. A call that never did has no talk time. */
let callConnected = false;
/** Bumped on sign-out, so a late response never lands in the next account. */
let historyGeneration = 0;
let loadingHistory: Promise<void> | null = null;
/** False until the first live page has set the paging position. */
let pagingStarted = false;

export const useCallStore = create<CallState>((set, get) => {
  /** Appends the finished call to local history and clears call state. */
  const finalizeCall = (direction: Call['direction'] = 'outgoing') => {
    callGeneration += 1;
    const { activeCall, calls } = get();
    if (activeCall) {
      const durationSeconds = callConnected || !get().isLiveCall
        ? Math.max(1, Math.round((Date.now() - activeCall.startedAt) / 1000))
        : 0;
      const endedCall: Call = {
        id: `call-local-${Date.now()}`,
        contactId: activeCall.contactId,
        phoneNumber: activeCall.phoneNumber,
        direction,
        channel: 'business',
        durationSeconds,
        timestamp: new Date().toISOString(),
        isRecorded: activeCall.isRecording,
        hasVoicemail: false,
      };
      set({
        calls: [endedCall, ...calls],
        lastEndedCall: {
          serverUid: get().activeServerCallUid,
          phoneNumber: activeCall.phoneNumber,
          contactId: activeCall.contactId,
          displayName: activeCall.displayName,
          durationSeconds,
          endedAt: Date.now(),
        },
      });
    }
    callConnected = false;
    set({
      activeCall: null,
      callPhase: null,
      isLiveCall: false,
      isMuted: false,
      isOnHold: false,
      isSpeakerOn: false,
      activeMobileCallUuid: null, activeServerCallUid: null,
    });
    mobileCallService.finished();
    // Soft "end" tone once the call audio has been released.
    setTimeout(() => feedback.callEnded(), 400);
  };

  const voipListener = {
    onStatus: (status: VoipStatus, detail?: string) => {
      const push = notificationService.getRemotePushStatus();
      if (status === 'online') void prefetchCallIdentity();
      set({ voipStatus: status, voipDetail: status === 'online' && Platform.OS === 'android' && !usesWebVoipEngine && !push.ready
        ? `Outgoing calls ready. ${push.detail || 'Closed-app call notifications are not registered yet.'}` : detail });
    },

    onIncoming: (info: IncomingCallInfo) => {
      // Use the ATS contact name when the caller is already known.
      const known = Object.values(get().callContacts).find(
        (c) => c.phone && info.phoneNumber.replace(/\D/g, '').endsWith(c.phone.replace(/\D/g, '').slice(-9)),
      );
      const displayName = known?.name || info.callerName || formatUk(info.phoneNumber);
      set({ incomingCall: { phoneNumber: info.phoneNumber, displayName } });
      // Ringing in the background: surface it (full-screen / heads-up alert).
      if (AppState.currentState !== 'active') {
        keepAlive.showIncomingCall(displayName, 'Incoming call · Business line');
      }
    },

    onCallFailed: (message: string) => {
      Alert.alert('Call ended', message);
    },

    onCallQuality: (reading: QualityReading | null, poor: boolean) => {
      set({ callQuality: reading, poorConnection: poor });
    },

    onCallPhase: (phase: VoipCallPhase) => {
      // Native mobile invitations own their foreground call notification.
      // In particular, connecting/hold must not dismiss an established call.
      if (phase !== 'ringing' && !get().activeMobileCallUuid) keepAlive.clearIncomingCall();
      if (phase === 'ended') {
        const { activeCall, incomingCall } = get();
        if (incomingCall) {
          // Caller hung up before we answered.
          set({ incomingCall: null });
          mobileCallService.finished();
          return;
        }
        if (activeCall) finalizeCall(get().activeMobileCallUuid ? 'incoming' : 'outgoing');
        return;
      }
      const prevPhase = get().callPhase;
      set({ callPhase: phase, isOnHold: phase === 'held' });
      // Restart the timer the moment the call first connects (not on unhold).
      if (phase === 'active') callConnected = true;
      if (phase === 'active' && prevPhase !== 'active' && prevPhase !== 'held') {
        if (get().activeMobileCallUuid) mobileCallService.markMediaActive();
        const { activeCall } = get();
        if (activeCall) {
          set({ activeCall: { ...activeCall, startedAt: Date.now() } });
          feedback.answered();
        }
      }
    },
  };

  return {
    status: 'idle',
    calls: [],
    voicemails: [],
    callContacts: {},
    nextCallsOffset: null,
    loadingMoreCalls: false,
    loadMoreCallsError: '',

    voipStatus: voipSupported ? 'offline' : 'unavailable',
    voipDetail: undefined,
    callQuality: null,
    poorConnection: false,

    activeCall: null,
    callPhase: null,
    isLiveCall: false,
    lastEndedCall: null,
    incomingCall: null,
    activeMobileCallUuid: null, activeServerCallUid: null,
    pushReady: false,

    isMuted: false,
    isOnHold: false,
    isSpeakerOn: false,
    callNotes: [],

    dialedNumber: '',

    load: () => {
      if (loadingHistory) return loadingHistory;
      const generation = historyGeneration;
      const current = () => generation === historyGeneration;

      const loadCalls = async () => {
        if (get().status !== 'ready') {
          if (get().status !== 'loading') set({ status: 'loading' });
          // Last known calls first; the server refresh continues behind them.
          const cached = await callHistoryCache.read();
          if (current() && cached?.calls.length && !get().calls.length) {
            set({ calls: cached.calls, callContacts: cached.contacts, status: 'ready' });
          }
        }
        if (!current()) return;
        try {
          const page = await callService.getCalls();
          if (!current()) return;
          const merged = mergeLatest(get().calls, page.calls, page.next !== null);
          const contacts = { ...get().callContacts, ...page.contacts };
          const contactsChanged = JSON.stringify(contacts) !== JSON.stringify(get().callContacts);
          set({
            status: 'ready',
            ...(merged.calls !== get().calls ? { calls: merged.calls } : {}),
            ...(contactsChanged ? { callContacts: contacts } : {}),
            // Later pages already loaded keep their place.
            ...(merged.reset || !pagingStarted ? { nextCallsOffset: page.next } : {}),
          });
          pagingStarted = true;
          if (merged.calls.length) void callHistoryCache.write(merged.calls, contacts);
          else void callHistoryCache.clear();
        } catch (error) {
          console.warn('[calls] history failed:', error);
          if (current() && get().status !== 'ready') set({ status: 'error' });
        }
      };
      // Voicemails load on their own and never hold the call list back.
      const loadVoicemails = async () => {
        try {
          const voicemails = await callService.getVoicemails();
          if (current()) set({ voicemails });
        } catch (error) {
          console.warn('[calls] voicemails failed:', error);
        }
      };

      const run: Promise<void> = Promise.all([loadCalls(), loadVoicemails()]).then(() => {
        if (loadingHistory === run) loadingHistory = null;
      });
      loadingHistory = run;
      return run;
    },

    loadMoreCalls: async () => {
      const offset = get().nextCallsOffset;
      if (offset === null || get().loadingMoreCalls) return;
      const generation = historyGeneration;
      set({ loadingMoreCalls: true, loadMoreCallsError: '' });
      try {
        const page = await callService.getCalls(offset);
        // Signed out, or the list started again, while this page was loading.
        if (generation !== historyGeneration || get().nextCallsOffset !== offset) return;
        set((s) => ({
          calls: appendOlder(s.calls, page.calls),
          callContacts: { ...s.callContacts, ...page.contacts },
          nextCallsOffset: page.next,
        }));
      } catch (error) {
        console.warn('[calls] older calls failed:', error);
        if (generation === historyGeneration) set({ loadMoreCallsError: 'Could not load older calls. Try again.' });
      } finally {
        if (generation === historyGeneration) set({ loadingMoreCalls: false });
      }
    },

    deleteCalls: async (callId, scope) => {
      const generation = historyGeneration;
      const gone = new Set(await callService.deleteCalls(callId, scope));
      if (generation !== historyGeneration) return;
      const calls = get().calls.filter((call) => !gone.has(call.id));
      const removed = get().calls.length - calls.length;
      const next = get().nextCallsOffset;
      // The server's list is shorter now, so the next page starts earlier.
      set({ calls, nextCallsOffset: next === null ? null : Math.max(0, next - removed) });
      if (calls.length) await callHistoryCache.write(calls, get().callContacts);
      else await callHistoryCache.clear();
      void get().load(); // voicemails left on those calls go too
    },

    resetHistory: () => {
      historyGeneration += 1;
      loadingHistory = null;
      pagingStarted = false;
      set({
        status: 'idle', calls: [], voicemails: [], callContacts: {}, dialedNumber: '',
        nextCallsOffset: null, loadingMoreCalls: false, loadMoreCallsError: '',
      });
      void callHistoryCache.clear();
    },

    markVoicemailRead: (id) => {
      void callService.markVoicemailRead(id);
      set((s) => ({
        voicemails: s.voicemails.map((v) =>
          v.id === id ? { ...v, consultantNotified: true } : v,
        ),
      }));
    },

    initVoip: () => {
      // Already registered (e.g. started in the background, then the app was
      // opened): don't reconnect, it would drop a call that is ringing.
      if (voipInitialised) return;
      voipInitialised = true;
      voipService.setListener(voipListener);
      get().warmLine();
      if (['android', 'ios'].includes(Platform.OS) && !usesWebVoipEngine) {
        const startPush = () => mobileCallService.start({
          onInvitation: (call) => {
            if (get().activeCall) return;
            set({ incomingCall: { phoneNumber: call.caller.number,
              displayName: call.caller.name || formatUk(call.caller.number), callUuid: call.call_uuid, voiceCallUid: call.voice_call_uid || call.call_uuid } });
          },
          onDismiss: (uid) => {
            if (get().incomingCall?.callUuid === uid) set({ incomingCall: null });
            if (get().activeMobileCallUuid === uid) {
              voipService.hangup();
              finalizeCall('incoming');
            }
          },
          onAnswerRequested: () => get().answerIncoming(),
          onEndRequested: () => { voipService.hangup(); finalizeCall('incoming'); },
          onError: (message) => Alert.alert('Incoming call', message),
        });
        startPush();
        notificationService.setStatusListener((status) => set({ pushReady: status.ready, pushDetail: status.detail }));
        void notificationService.registerRemotePush().then((status) => {
          if (!voipInitialised) return;
          set({ pushReady: status.ready, pushDetail: status.detail });
          if (status.ready || status.ringsByPush) startPush();
          else set({ voipDetail: status.detail || 'Closed-app calls need push registration.' });
        });
      }
    },

    reconnectVoip: () => {
      get().warmLine();
    },

    warmLine: () => {
      if (!voipInitialised || !voipSupported) return;
      // connect() re-registers from scratch, so only when the line is down.
      if (!voipService.isOnline) void voipService.connect().catch(() => undefined);
      void prefetchCallIdentity();
    },

    shutdownVoip: () => {
      voipInitialised = false;
      callGeneration += 1;
      clearCallIdentity();
      mobileCallService.stop();
      notificationService.setStatusListener(null);
      notificationService.stopRemotePush();
      keepAlive.stop();
      void voipService.disconnect();
      voipService.setListener(null);
      set({
        incomingCall: null,
        activeCall: null,
        callPhase: null,
        isLiveCall: false,
        isMuted: false,
        isOnHold: false,
        isSpeakerOn: false,
        activeMobileCallUuid: null, activeServerCallUid: null,
        pushReady: false,
      });
    },

    startCall: async ({ phoneNumber, contact, channel = 'phone' }) => {
      // One tap to call: the call screen shows "Calling…" straight away and
      // dialling continues behind it. Never falls back to the native dialler.
      const generation = ++callGeneration;
      set({
        activeCall: buildActiveCall(phoneNumber, contact),
        callPhase: voipSupported ? 'dialing' : null,
        isLiveCall: voipSupported,
        isMuted: false,
        isOnHold: false,
        isSpeakerOn: false,
        callNotes: [],
      });
      // Simulated call (web or mock mode — no phone line).
      if (!voipSupported) return;
      /** False once the user ended this call before it was placed. */
      const current = () => callGeneration === generation && Boolean(get().activeCall);
      const fail = (error: unknown) => {
        if (!current()) return;
        set({ activeCall: null, callPhase: null, isLiveCall: false });
        throw error;
      };
      // If the line is reconnecting (or briefly throttled), wait for it.
      if (!voipService.isOnline) {
        void voipService.connect();
        const deadline = Date.now() + 20000;
        while (!voipService.isOnline && Date.now() < deadline && current()) {
          await new Promise<void>((resolve) => setTimeout(resolve, 250));
        }
        if (!current()) return;
        if (!voipService.isOnline) {
          fail(new Error('Your business line is still connecting. Please try again in a moment.'));
          return;
        }
      }
      try {
        await voipService.startCall(phoneNumber, channel);
      } catch (error) {
        fail(error);
        return;
      }
      // Ended while the call was being placed: drop the new leg.
      if (!current()) voipService.hangup();
    },

    answerIncoming: async () => {
      const incoming = get().incomingCall;
      if (!incoming) return;
      if (!incoming.callUuid) keepAlive.clearIncomingCall();
      const contact = Object.values(get().callContacts).find(
        (c) => c.name === incoming.displayName,
      );
      set({
        incomingCall: null,
        activeCall: buildActiveCall(incoming.phoneNumber, contact, incoming.displayName),
        callPhase: 'connecting',
        isLiveCall: true,
        isMuted: false,
        isOnHold: false,
        isSpeakerOn: false,
        callNotes: [],
        activeMobileCallUuid: incoming.callUuid || null,
        activeServerCallUid: incoming.voiceCallUid || incoming.callUuid || null,
      });
      try {
        if (incoming.callUuid) {
          const invitation = await mobileCallService.prepareAnswer(incoming.callUuid);
          set({ activeServerCallUid: invitation.voice_call_uid || invitation.call_uuid });
          await nativeVoipService.answerMobileInvitation(invitation);
        } else await voipService.answer();
      } catch (error) {
        void mobileCallService.declineOrEnd().catch(() => undefined);
        set({ activeCall: null, callPhase: null, isLiveCall: false, activeMobileCallUuid: null });
        throw error;
      }
    },

    declineIncoming: () => {
      if (get().incomingCall?.callUuid) void mobileCallService.declineOrEnd().catch(() => undefined);
      keepAlive.clearIncomingCall();
      voipService.decline();
      set({ incomingCall: null });
    },

    endCall: () => {
      const incoming = Boolean(get().activeMobileCallUuid);
      if (incoming) void mobileCallService.declineOrEnd().catch(() => undefined);
      if (get().isLiveCall) voipService.hangup();
      finalizeCall(incoming ? 'incoming' : 'outgoing');
    },

    toggleMute: () => {
      const next = !get().isMuted;
      if (get().isLiveCall) voipService.setMuted(next);
      set({ isMuted: next });
    },

    toggleHold: () => {
      const next = !get().isOnHold;
      if (get().isLiveCall) void voipService.setHeld(next);
      set({ isOnHold: next });
    },

    toggleSpeaker: () => {
      const next = !get().isSpeakerOn;
      if (get().isLiveCall) voipService.setSpeaker(next);
      set({ isSpeakerOn: next });
    },

    sendDtmf: (digit) => {
      if (get().isLiveCall) voipService.sendDtmf(digit);
    },

    addCallNote: (note) => {
      set((s) => ({ callNotes: [...s.callNotes, note] }));
      // Saved to the call record when the server call is known (guide section 13).
      const uid = get().activeServerCallUid;
      if (uid) void callExtrasService.addNote(uid, note).catch(() => undefined);
    },
    clearLastEndedCall: () => set({ lastEndedCall: null }),

    appendDigit: (digit) =>
      set((s) => ({
        dialedNumber:
          s.dialedNumber.length < 16 ? s.dialedNumber + digit : s.dialedNumber,
      })),
    deleteDigit: () => set((s) => ({ dialedNumber: s.dialedNumber.slice(0, -1) })),
    clearDialedNumber: () => set({ dialedNumber: '' }),
  };
});

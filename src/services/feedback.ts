import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';
import { useCallStore } from '../store/callStore';
import { useSettingsStore } from '../store/settingsStore';

/**
 * Fix list §9: light, professional haptics and short UI sounds.
 * - Sounds and Haptics each follow their Settings toggle (default On).
 * - Sounds respect the iPhone silent switch (playsInSilentMode: false).
 * - Nothing plays during a live call except the call controls' own tones.
 */

type SoundName = 'tap' | 'key' | 'connect' | 'end' | 'send' | 'chime';

const SOURCES: Record<SoundName, number> = {
  tap: require('../../assets/sounds/tap.wav'),
  key: require('../../assets/sounds/key.wav'),
  connect: require('../../assets/sounds/connect.wav'),
  end: require('../../assets/sounds/end.wav'),
  send: require('../../assets/sounds/send.wav'),
  chime: require('../../assets/sounds/chime.wav'),
};

const players: Partial<Record<SoundName, AudioPlayer>> = {};

/**
 * Button and keypad clicks: a few players per sound, rewound after each use,
 * so the click is instant and fast presses never cut each other off.
 */
const CLICK_PLAYERS = 4;
const REWIND_MS = 200;
const clicks: Partial<Record<SoundName, { pool: AudioPlayer[]; next: number }>> = {};
let audioModeSet = false;

function inCall(): boolean {
  const s = useCallStore.getState();
  return Boolean(s.activeCall || s.incomingCall);
}

function soundsOn(): boolean {
  return useSettingsStore.getState().soundsEnabled;
}

function hapticsOn(): boolean {
  return Platform.OS !== 'web' && useSettingsStore.getState().hapticsEnabled;
}

async function play(name: SoundName, { duringCall = false } = {}): Promise<void> {
  if (!soundsOn() || (!duringCall && inCall())) return;
  try {
    if (!audioModeSet) {
      audioModeSet = true;
      // Silent switch respected; mixes with (never stops) the user's music.
      await setAudioModeAsync({ playsInSilentMode: false, interruptionMode: 'mixWithOthers' });
    }
    let player = players[name];
    if (!player) {
      player = createAudioPlayer(SOURCES[name]);
      player.volume = 0.5;
      players[name] = player;
    }
    await player.seekTo(0);
    player.play();
  } catch {
    // UI sounds are decoration: never let them break an action.
  }
}

async function click(name: 'tap' | 'key'): Promise<void> {
  if (!soundsOn() || inCall()) return;
  try {
    if (!audioModeSet) {
      audioModeSet = true;
      await setAudioModeAsync({ playsInSilentMode: false, interruptionMode: 'mixWithOthers' });
    }
    const set = (clicks[name] ??= {
      pool: Array.from({ length: CLICK_PLAYERS }, () => {
        const player = createAudioPlayer(SOURCES[name]);
        player.volume = 0.6;
        return player;
      }),
      next: 0,
    });
    const player = set.pool[set.next];
    set.next = (set.next + 1) % CLICK_PLAYERS;
    player.play();
    setTimeout(() => {
      try {
        player.pause();
        void player.seekTo(0).catch(() => undefined);
      } catch {
        // Player already gone: nothing to rewind.
      }
    }, REWIND_MS);
  } catch {
    // UI sounds are decoration: never let them break an action.
  }
}

function impact(style: Haptics.ImpactFeedbackStyle, { duringCall = false } = {}) {
  if (!hapticsOn() || (!duringCall && inCall())) return;
  void Haptics.impactAsync(style).catch(() => undefined);
}

function notify(type: Haptics.NotificationFeedbackType, { duringCall = false } = {}) {
  if (!hapticsOn() || (!duringCall && inCall())) return;
  void Haptics.notificationAsync(type).catch(() => undefined);
}

export const feedback = {
  /** Any button, tab or switch: light tap + soft phone click. Silent during a call. */
  press() {
    impact(Haptics.ImpactFeedbackStyle.Light);
    void click('tap');
  },
  /**
   * Keypad key: light haptic + soft key click. On the in-call keypad only the
   * haptic fires — the call itself carries the DTMF tone, and UI audio must
   * never touch the live call's audio session.
   */
  key(duringCall = false) {
    impact(Haptics.ImpactFeedbackStyle.Light, { duringCall });
    if (!duringCall) void click('key');
  },
  /** Dial button pressed: medium haptic + soft "connect" tone. */
  dial() {
    impact(Haptics.ImpactFeedbackStyle.Medium);
    void play('connect');
  },
  /** Call ended: soft "end" tone. */
  callEnded() {
    void play('end', { duringCall: true });
  },
  /** Call answered (dial button turns Mint): success haptic only, no sound over the call. */
  answered() {
    notify(Haptics.NotificationFeedbackType.Success, { duringCall: true });
  },
  /** Message sent: light haptic + "whoosh". */
  send() {
    impact(Haptics.ImpactFeedbackStyle.Light);
    void play('send');
  },
  /** Connect → Connected, sync finished: success haptic + short chime. */
  success() {
    notify(Haptics.NotificationFeedbackType.Success);
    void play('chime');
  },
  /** New alert arrived. */
  alert() {
    notify(Haptics.NotificationFeedbackType.Warning);
  },
  /** Pull to refresh / Sync now finished: light haptic. */
  refreshed() {
    impact(Haptics.ImpactFeedbackStyle.Light);
  },
  /** Field error: error haptic (paired with the 2× shake). */
  error() {
    notify(Haptics.NotificationFeedbackType.Error);
  },
};

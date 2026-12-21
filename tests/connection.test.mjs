import assert from 'node:assert/strict';
import test from 'node:test';
import {
  OFFLINE_TEXT, QualityWarning, connectionKindOf, packetLossPercent, readQuality, shouldReconnect,
  showConnectionStrip,
} from '../src/utils/connection.ts';

test('status strip shows only when offline, with the design 22 wording', () => {
  assert.equal(OFFLINE_TEXT.title, 'No Internet Connection');
  assert.equal(OFFLINE_TEXT.subtitle, 'Reconnecting automatically');
  assert.equal(OFFLINE_TEXT.tag, 'Offline');
  assert.ok(showConnectionStrip('offline'));
  assert.ok(!showConnectionStrip('wifi'));
  assert.ok(!showConnectionStrip('mobileData'));
  assert.ok(!showConnectionStrip('wired'));
  assert.ok(!showConnectionStrip(null));
});

test('network type maps to the strip', () => {
  assert.equal(connectionKindOf({ type: 'wifi', isConnected: true }), 'wifi');
  assert.equal(connectionKindOf({ type: 'cellular', isConnected: true }), 'mobileData');
  assert.equal(connectionKindOf({ type: 'ethernet', isConnected: true }), 'wired');
  assert.equal(connectionKindOf({ type: 'none', isConnected: false }), 'offline');
  assert.equal(connectionKindOf({ type: 'wifi', isConnected: true, isInternetReachable: false }), 'offline');
  assert.equal(connectionKindOf({ type: 'unknown', isConnected: true }), 'wifi');
});

test('reconnect when back online or switching Wi-Fi and 4G / 5G only', () => {
  assert.ok(shouldReconnect('offline', 'wifi'));
  assert.ok(shouldReconnect('wifi', 'mobileData'));
  assert.ok(!shouldReconnect('wifi', 'wifi'));
  assert.ok(!shouldReconnect('wifi', 'offline'));
  assert.ok(!shouldReconnect(null, 'wifi'));
});

test('quality reading: ms, packet loss and poor thresholds', () => {
  assert.equal(packetLossPercent({ packetsLost: 2, packetsReceived: 998 }), 0.2);
  assert.equal(packetLossPercent(null), null);
  const good = readQuality({ rtt: 0.042, jitter: 0.006, mos: 4.3, quality: 'excellent', inboundAudio: { packetsLost: 2, packetsReceived: 998 } });
  assert.deepEqual(good, { latencyMs: 42, jitterMs: 6, packetLossPercent: 0.2, mos: 4.3, poor: false });
  assert.ok(readQuality({ rtt: 0.05, jitter: 0.045 }).poor);
  assert.ok(readQuality({ rtt: 0.4, jitter: 0.01 }).poor);
  assert.ok(readQuality({ quality: 'bad' }).poor);
  assert.ok(readQuality({ inboundAudio: { packetsLost: 5, packetsReceived: 95 } }).poor);
});

test('Poor Connection shows after ~4 s of bad readings and clears after ~2 s of good', () => {
  const w = new QualityWarning();
  w.update(true, 0);
  w.update(true, 3000);
  assert.equal(w.showing, false);
  assert.equal(w.update(true, 4000), true);
  assert.equal(w.showing, true);
  w.update(false, 4500); // one good sample does not clear it
  assert.equal(w.showing, true);
  w.update(true, 4700);
  w.update(false, 5000);
  w.update(false, 7000);
  assert.equal(w.showing, false);
});

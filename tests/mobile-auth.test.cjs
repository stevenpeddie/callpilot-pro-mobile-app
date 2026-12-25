/* global __dirname */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const test = require('node:test');
const root = path.resolve(__dirname, '../src/services');
const tick = () => new Promise(r => setImmediate(r));
function runtime(platform = 'android') {
  const cache = new Map(), storage = new Map(), calls = [], nativeCalls = [], secureWrites = [];
  let fetcher = async () => { throw new Error('No test response'); }, tokenListener;
  let permission = { granted: true, status: 'granted', canAskAgain: false }, permissionRequests = 0;
  const notifications = {
    AndroidImportance: { MAX: 5, HIGH: 4 }, setNotificationHandler() {},
    async setNotificationChannelAsync() {}, async getPermissionsAsync() { return permission; },
    async requestPermissionsAsync() { permissionRequests++; return permission; },
    async getDevicePushTokenAsync() { return { type: platform, data: 'native-device-token' }; },
    addPushTokenListener(cb) { tokenListener = cb; return { remove() { tokenListener = null; } }; },
    async scheduleNotificationAsync() {},
  };
  const native = { available: true, configureSession: (...args) => nativeCalls.push(['configure', ...args]), clearSession: () => nativeCalls.push(['clear']) };
  function load(file) {
    file = path.resolve(root, file);
    if (!file.endsWith('.ts')) file += '.ts';
    if (cache.has(file)) return cache.get(file).exports;
    const module = { exports: {} }; cache.set(file, module);
    const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, esModuleInterop: true } }).outputText;
    const customRequire = name => {
      if (name === '@react-native-async-storage/async-storage' || name === 'expo-secure-store') return { __esModule: true, default: {
        getItem: async k => storage.get(k) ?? null, setItem: async (k,v) => storage.set(k,v), removeItem: async k => storage.delete(k),
      }, AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 3, getItemAsync: async k => storage.get(k) ?? null,
        setItemAsync: async (key, value, options) => { secureWrites.push({ key, options }); storage.set(key, value); },
        deleteItemAsync: async k => storage.delete(k) };
      if (name === 'react-native') return { Platform: { OS: platform } };
      if (name === 'expo-constants') return { __esModule: true, default: { executionEnvironment: 'standalone' }, ExecutionEnvironment: { StoreClient: 'storeClient' } };
      if (name === 'expo-notifications') return notifications;
      if (name.includes('modules/callpilot-keepalive')) return { nativeCallPush: native, iosCallPush: { token: async () => 'apple-voip-token', environment: () => 'production', onToken: () => ({ remove() {} }) } };
      if (name === './config') return { SERVICE_MODE: 'live', mockDelay: async () => {} };
      if (name === '../data/constants') return { BUSINESS_NUMBER: '', CONSULTANT_NAME: 'Mock', MOCK_OTP: '123456' };
      if (name.startsWith('.')) return load(path.resolve(path.dirname(file), name));
      throw new Error(`Unexpected import ${name}`);
    };
    const wrapper = vm.runInThisContext(`(function(require,module,exports,fetch,setTimeout,clearTimeout,AbortController,process){${code}\n})`, { filename: file });
    wrapper(customRequire, module, module.exports, async (url, opts) => { const request = { url, path: new URL(url).pathname.replace('/api/v1',''), ...opts, body: opts.body ? JSON.parse(opts.body) : undefined }; calls.push(request); return fetcher(request); }, setTimeout, clearTimeout, AbortController, { env: {} });
    return module.exports;
  }
  return { load, calls, nativeCalls, secureWrites, storage, onFetch: fn => { fetcher = fn; }, rotate: value => tokenListener?.({ type: 'android', data: value }), setPermission: value => { permission = value; }, permissionRequests: () => permissionRequests };
}
const response = (status, data) => ({ status, ok: status >= 200 && status < 300, text: async () => JSON.stringify(data), json: async () => data });
test('OTP-bound mobile sessions, Firebase registration, offline restore and account isolation', async () => {
  const r = runtime(), api = r.load('api'), auth = r.load('authService').authService;
  r.onFetch(q => {
    if (q.path === '/token') { assert.equal(q.body.mobile_device, true); return response(200, { otp_required: true, otp_challenge: 'challenge-uid' }); }
    if (q.path === '/token/verify-otp') { assert.deepEqual(q.body, { otp_challenge: 'challenge-uid', otp_code: '123456' }); return response(200, { access: 'otp-access', refresh: 'otp-refresh' }); }
    if (q.path === '/jigsaw/overview/') return response(200, { organization: { uid: 'business-uid' } });
    if (q.path === '/jigsaw/auth/device/') { assert.equal(q.headers['X-Organization-Id'], 'business-uid'); assert.equal(q.body.platform, 'android'); return response(201, { device: { uid: 'handset-uid' }, access: 'bound-access', refresh: 'bound-refresh' }); }
    if (q.path === '/me/') return response(200, { email: 'owner@example.test', first_name: 'Test', last_name: 'Owner' });
    if (q.path === '/voice/api/setup/') {
      assert.equal(q.headers['X-Organization-Id'], 'business-uid');
      return response(200, { main_number: '+447418606984' });
    }
    throw new Error(q.path);
  });
  assert.equal((await auth.login('owner@example.test', 'fixture')).otpRequired, true);
  await auth.verifyOtp('owner@example.test', '123456');
  assert.deepEqual(api.tokenStore.getSession(), { deviceUid: 'handset-uid', organizationUid: 'business-uid' });
  const user = await auth.fetchSessionUser(); assert.equal(user.deviceUid, 'handset-uid');
  assert.equal(user.businessNumber, '+447418606984');
  assert.equal(r.calls.some(q => q.path === '/phone_number/'), false);
  let refreshCount = 0;
  r.onFetch(q => {
    if (q.path === '/jigsaw/auth/refresh/') { refreshCount++; assert.equal(q.body.refresh, 'bound-refresh'); return response(200, { access: 'new-access', refresh: 'new-refresh' }); }
    if (q.headers.Authorization === 'Bearer bound-access') return response(401, {});
    assert.equal(q.headers.Authorization, 'Bearer new-access'); assert.equal(q.headers['X-Organization-Id'], 'business-uid'); return response(200, { ok: true });
  });
  await Promise.all([api.apiRequest('/a'), api.apiRequest('/b')]); assert.equal(refreshCount, 1);
  r.onFetch(() => { throw new Error('Network offline'); });
  assert.equal((await auth.restoreSession()).email, user.email); assert.equal(api.tokenStore.isDeviceBound(), true);
  const push = r.load('notificationService').notificationService;
  r.onFetch(q => { assert.equal(q.path, '/jigsaw/devices/handset-uid/native-push/'); assert.equal(q.body.fcm_token, 'native-device-token'); return response(200, { fcm_registered: true }); });
  assert.equal((await push.registerRemotePush()).ready, true); assert.deepEqual(r.nativeCalls.at(-1), ['configure','handset-uid','business-uid']);
  r.onFetch(q => { assert.equal(q.body.fcm_token, 'rotated-native-token'); return response(200, { fcm_registered: true }); });
  r.rotate('rotated-native-token'); await tick(); await tick();
  r.onFetch(q => response(200, {})); await auth.logout(); assert.equal(api.tokenStore.hasSession(), false); assert.equal(r.nativeCalls.at(-1)[0], 'clear');
  assert.ok(r.calls.some(q => q.path === '/jigsaw/devices/handset-uid/native-push/' && q.method === 'DELETE'));
  assert.ok(r.calls.some(q => q.path === '/jigsaw/devices/handset-uid/revoke/' && q.method === 'POST'));
  const second = runtime(), secondApi = second.load('api');
  await secondApi.tokenStore.beginSession('fixture-access','fixture-refresh');
  let release;
  second.onFetch(() => new Promise(resolve => { release = resolve; }));
  const oldRequest = secondApi.apiRequest('/slow'); await tick(); await secondApi.tokenStore.clear(); release(response(200, { private: 'old account' }));
  await assert.rejects(oldRequest, e => e.status === 409); assert.equal(secondApi.tokenStore.hasSession(), false);

});


test('iPhone sign-in enrolls the verified session and registers PushKit without alert permission', async () => {
  const r = runtime('ios'), auth = r.load('authService').authService;
  r.setPermission({ granted: false, status: 'denied', canAskAgain: false });
  r.onFetch(q => {
    if (q.path === '/token') {
      assert.equal(q.body.mobile_device, true);
      return response(200, { otp_required: true, otp_challenge: 'challenge-uid' });
    }
    if (q.path === '/token/verify-otp') return response(200, { access: 'otp-access', refresh: 'otp-refresh' });
    if (q.path === '/jigsaw/overview/') return response(200, { organization: { uid: 'business' } });
    if (q.path === '/jigsaw/auth/device/') {
      assert.equal(q.body.platform, 'ios');
      return response(201, { device: { uid: 'handset' }, access: 'bound-access', refresh: 'bound-refresh' });
    }
    assert.equal(q.path, '/jigsaw/devices/handset/native-push/');
    assert.equal(q.headers.Authorization, 'Bearer bound-access');
    assert.deepEqual(q.body, { apns_token: 'native-device-token', voip_token: 'apple-voip-token', environment: 'production' });
    return response(200, { voip_registered: true, apns_registered: true });
  });
  assert.equal((await auth.login('owner@example.test', 'fixture')).otpRequired, true);
  await auth.verifyOtp('owner@example.test', '123456');
  assert.equal((await r.load('notificationService').notificationService.registerRemotePush()).ready, true);
  assert.equal(r.permissionRequests(), 0);
  assert.equal(r.secureWrites[0].options, undefined);
  assert.equal(r.secureWrites.at(-1).options.keychainAccessible, 3);
});

test('iPhone is Ready only when both Apple tokens are registered, and reports every change', async () => {
  const r = runtime('ios'), { tokenStore } = r.load('api');
  await tokenStore.beginSession('bound-access', 'bound-refresh');
  await tokenStore.saveBoundSession('bound-access', 'bound-refresh', { deviceUid: 'handset', organizationUid: 'business' });
  const push = r.load('notificationService').notificationService;
  const seen = [];
  push.setStatusListener((status) => seen.push(status.ready));
  let flags = { voip_registered: true, apns_registered: false };
  r.onFetch(() => response(200, flags));
  const partial = await push.registerRemotePush();
  assert.equal(partial.ready, false);
  assert.equal(partial.ringsByPush, true);
  assert.match(partial.detail, /notification token/);
  flags = { voip_registered: false, apns_registered: true };
  const noVoip = await push.registerRemotePush();
  assert.equal(noVoip.ready, false);
  assert.equal(Boolean(noVoip.ringsByPush), false);
  flags = { voip_registered: true, apns_registered: true };
  assert.equal((await push.registerRemotePush()).ready, true);
  assert.deepEqual(seen, [false, false, true]);
});

test('notification permission changes recover without repeated denied prompts', async () => {
  const r = runtime(), { tokenStore } = r.load('api');
  await tokenStore.beginSession('bound-access', 'bound-refresh');
  await tokenStore.saveBoundSession('bound-access', 'bound-refresh', { deviceUid: 'handset', organizationUid: 'business' });
  const push = r.load('notificationService').notificationService;
  r.setPermission({ granted: false, status: 'denied', canAskAgain: true });
  assert.equal(await push.ensureReady(), false);
  assert.equal((await push.registerRemotePush()).ready, false);
  assert.equal(r.permissionRequests(), 0);
  r.setPermission({ granted: true, status: 'granted', canAskAgain: false });
  r.onFetch(() => response(200, { fcm_registered: true }));
  assert.equal((await push.registerRemotePush()).ready, true);
  assert.equal(r.permissionRequests(), 0);
});

test('business line follows voice setup across restore and never uses the legacy inventory', async () => {
  const r = runtime(), api = r.load('api'), auth = r.load('authService').authService;
  await api.tokenStore.beginSession('bound-access', 'bound-refresh');
  await api.tokenStore.saveBoundSession('bound-access', 'bound-refresh', { deviceUid: 'handset', organizationUid: 'business' });
  const stale = { id: 'owner@example.test', email: 'owner@example.test', name: 'Owner', businessNumber: '+447700900111' };
  await api.tokenStore.setUser(stale);
  let mainNumber = '+447700900222';
  r.onFetch(q => {
    if (q.path === '/me/') return response(200, { email: stale.email });
    if (q.path === '/voice/api/setup/') {
      assert.equal(q.headers['X-Organization-Id'], 'business');
      return response(200, { main_number: mainNumber });
    }
    // A legacy inventory entry must never become the business caller ID.
    if (q.path === '/phone_number/') return response(200, { results: [{ phone_number: stale.businessNumber }] });
    throw new Error(q.path);
  });
  assert.equal((await auth.restoreSession()).businessNumber, mainNumber);
  mainNumber = '+447700900333';
  assert.equal((await auth.restoreSession()).businessNumber, mainNumber);
  assert.equal(api.tokenStore.getCachedUser().businessNumber, mainNumber);
  assert.equal(r.calls.some(q => q.path === '/phone_number/'), false);
});

test('missing main voice line or phone access leaves the number unavailable', async () => {
  for (const status of [200, 403]) {
    const r = runtime(), api = r.load('api'), auth = r.load('authService').authService;
    await api.tokenStore.beginSession('access', 'refresh');
    await api.tokenStore.setUser({ id: 'owner@example.test', email: 'owner@example.test', name: 'Owner', businessNumber: '+447700900111' });
    r.onFetch(q => {
      if (q.path === '/me/') return response(200, { email: 'owner@example.test' });
      assert.equal(q.path, '/voice/api/setup/');
      return response(status, { main_number: null });
    });
    assert.equal((await auth.fetchSessionUser()).businessNumber, '');
    assert.equal(api.tokenStore.getCachedUser().businessNumber, '');
  }
});


test('password-only legacy sign-in never silently creates native device access', async () => {
  const r = runtime('web'), api = r.load('api'), auth = r.load('authService').authService;
  r.onFetch(q => {
    assert.equal(q.path, '/token');
    assert.equal(q.body.mobile_device, undefined);
    return response(200, { otp_required: false, access: 'password-access', refresh: 'password-refresh' });
  });
  assert.equal((await auth.login('owner@example.test', 'fixture')).otpRequired, false);
  assert.equal(api.tokenStore.isDeviceBound(), false);
  assert.equal((await r.load('notificationService').notificationService.registerRemotePush()).ready, false);
  assert.equal(r.calls.length, 1);
});


test('tapped message and alert pushes resolve to authenticated screens', async () => {
  const r = runtime(), { tokenStore } = r.load('api');
  await tokenStore.beginSession('bound-access', 'bound-refresh');
  await tokenStore.saveBoundSession('bound-access', 'bound-refresh', { deviceUid: 'handset', organizationUid: 'business' });
  const routing = r.load('pushRouting');
  // Closed-app FCM taps carry data on the remote message, local ones on content.
  const tapped = { notification: { request: { content: { data: null }, trigger: { remoteMessage: { data: { kind: 'callpilot_message', message_uid: 'message-uid', organization_uid: 'business' } } } } } };
  const data = routing.pushDataOf(tapped);
  assert.equal(routing.pushKind(data), 'message');
  r.onFetch(q => { assert.equal(q.path, '/jigsaw/messages/message-uid/'); return response(200, { message: { uid: 'message-uid', contact: null, to_number: '+447700900111', body: 'private', channel: 'sms', direction: 'inbound', status: 'delivered', created_at: '2026-11-18T10:00:00Z' }, conversation_number: '+447700900111' }); });
  assert.equal(await routing.resolvePushUrl(data), `/chat/${encodeURIComponent('+447700900111__sms')}`);
  r.onFetch(() => response(200, { conversation_number: '+447700900222' }));
  assert.equal(await routing.resolvePushUrl(data), `/chat/${encodeURIComponent('+447700900222__sms')}`);
  r.onFetch(() => response(500, {}));
  assert.equal(await routing.resolvePushUrl(data), '/(tabs)/messages');
  const before = r.calls.length;
  assert.equal(await routing.resolvePushUrl({ ...data, organization_uid: 'another-business' }), null);
  assert.equal(await routing.resolvePushUrl({ kind: 'callpilot_alert', alert_uid: 'a', organization_uid: 'business' }), '/(tabs)/alerts');
  assert.equal(await routing.resolvePushUrl({ url: '/(tabs)/calls' }), '/(tabs)/calls');
  assert.equal(await routing.resolvePushUrl({ kind: 'incoming_call' }), null);
  assert.equal(r.calls.length, before);
});

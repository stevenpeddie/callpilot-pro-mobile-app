import { useFocusEffect, useRouter } from 'expo-router';
import { ChevronDown } from 'lucide-react-native';
import React, { useCallback, useState } from 'react';
import { AppState, Platform, Pressable, StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { rise } from '../../components/ui/motion';
import { ScreenContainer } from '../../components/layout/ScreenContainer';
import { ScreenHeader } from '../../components/layout/ScreenHeader';
import { CallForwardingSetting } from '../../components/settings/CallForwardingSetting';
import { OptionPicker } from '../../components/settings/OptionPicker';
import { AppButton } from '../../components/ui/AppButton';
import { AppText } from '../../components/ui/AppText';
import { Avatar } from '../../components/ui/Avatar';
import { BottomSheet } from '../../components/ui/BottomSheet';
import { BrandBorder } from '../../components/ui/BrandBorder';
import { Card } from '../../components/ui/Card';
import { ConfirmationModal } from '../../components/ui/ConfirmationModal';
import { Divider } from '../../components/ui/Divider';
import { SectionHeader } from '../../components/ui/SectionHeader';
import { SegmentedTabs } from '../../components/ui/SegmentedTabs';
import { SettingsRow } from '../../components/ui/SettingsRow';
import { ToggleRow } from '../../components/ui/ToggleRow';
import { useCapabilitiesQuery } from '../../hooks/useCapabilities';
import { usePhoneSettings } from '../../hooks/usePhoneSettings';
import { authService } from '../../services/authService';
import { settingsLoadError, type PhoneSettingKey } from '../../services/phoneSettingsService';
import { notificationService } from '../../services/notificationService';
import { describeCallPush } from '../../services/callPushDiagnostics';
import { nativeCallPush } from '../../../modules/callpilot-keepalive/src';
import { useAuthStore } from '../../store/authStore';
import { useSettingsStore } from '../../store/settingsStore';
import { useCallStore } from '../../store/callStore';
import { reloadAppAsync } from 'expo';
import { pushPreferences } from '../../services/preferencesSync';
import { ACCENT, colors, isDarkAppearance, radius, spacing, writeAppearance, type Appearance } from '../../theme';
import { OutOfHoursDestination } from '../../types';

/**
 * Preferences that are only stored on this phone and are not yet applied by
 * the CallPilot server. Hidden so the app never shows a control that does
 * nothing; switch on when the matching server settings exist.
 */
const SHOW_LOCAL_ONLY_SETTINGS = false;

const APPEARANCE_TABS = [
  { key: 'white' as const, label: 'Light' },
  { key: 'black' as const, label: 'Dark' },
];

const APPEARANCE_FILL = { white: ACCENT.aiBlue, black: ACCENT.aiBlue };

const CALL_KEYS: PhoneSettingKey[] = ['record_calls', 'missed_call_text_back'];

const AUTOMATION: [PhoneSettingKey, string][] = [
  ['save_calls_to_crm', 'Save Calls To CRM / ATS'],
  ['speech_triggers', 'Speech Triggers'],
  ['sms_fallback', 'SMS Fallback'],
];

const AUTOMATION_KEYS = AUTOMATION.map(([key]) => key);

/** Systems the server reports in M capabilities/. */
const CONNECTIONS = [
  { key: 'jobadder', label: 'JobAdder' },
  { key: 'email', label: 'Email' },
  { key: 'timesheet_portal', label: 'Timesheet Portal' },
  { key: 'ai', label: 'AI' },
];

const STATUS_TABS = [
  { key: 'available' as const, label: 'Available' },
  { key: 'dnd' as const, label: 'Do not disturb' },
];

const HOUR_PRESETS = ['08:00–16:30', '09:00–17:30', '09:30–18:00'] as const;
const DESTINATIONS: readonly OutOfHoursDestination[] = [
  'Voicemail',
  'Mobile',
  'Out-of-hours team',
];

export default function SettingsScreen() {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const settings = useSettingsStore();
  const pushReady = useCallStore((state) => state.pushReady);
  const pushDetail = useCallStore((state) => state.pushDetail);
  const [checkingPush, setCheckingPush] = useState(false);
  const [showDiagnostics, setShowDiagnostics] = useState(false);
  const [callPushDiagnostics, setCallPushDiagnostics] = useState(() => nativeCallPush.getDiagnostics());

  const [hoursPickerOpen, setHoursPickerOpen] = useState(false);
  const [destinationPickerOpen, setDestinationPickerOpen] = useState(false);
  const [signOutDevicesOpen, setSignOutDevicesOpen] = useState(false);
  const [signOutOpen, setSignOutOpen] = useState(false);
  const [revoking, setRevoking] = useState(false);

  const phone = usePhoneSettings();
  const capabilities = useCapabilitiesQuery();
  const { refetch: refetchCapabilities } = capabilities;
  // Connections can change on the dashboard: read again on opening Settings or returning to the app.
  useFocusEffect(
    useCallback(() => {
      void refetchCapabilities();
      const subscription = AppState.addEventListener('change', (state) => {
        if (state === 'active') void refetchCapabilities();
      });
      return () => subscription.remove();
    }, [refetchCapabilities]),
  );
  const [connectionsOpen, setConnectionsOpen] = useState(false);
  const connectionStates = capabilities.data?.connections;
  const connections = CONNECTIONS.map(({ key, label }) => ({ label, on: connectionStates?.[key] === true }));
  const connectionsReady = CONNECTIONS.every(({ key }) => typeof connectionStates?.[key] === 'boolean');
  const connectionsError =
    connectionsReady || capabilities.isFetching
      ? ''
      : capabilities.data
        ? 'Connections need a CallPilot server update.'
        : settingsLoadError(capabilities.error);
  /** Shown once Record Calls is switched on: the business line has the last word. */
  const [recordingNote, setRecordingNote] = useState(false);

  /** The user's own server switch: a real saved value, or a spinner / Unavailable. Never a guess. */
  const switchRow = (key: PhoneSettingKey, title: string, divider = true) => {
    const on = phone.settings[key];
    if (on === undefined) {
      return (
        <SettingsRow key={key} title={title} divider={divider} loading={phone.loading} value={phone.loading ? undefined : 'Unavailable'} />
      );
    }
    return (
      <SettingsRow
        key={key}
        title={title}
        note={key === 'record_calls' && recordingNote && on ? 'Only on lines with recording switched on.' : undefined}
        divider={divider}
        on={on}
        disabled={phone.isSaving(key)}
        onToggle={() => {
          if (key === 'record_calls') setRecordingNote(!on);
          phone.toggle(key);
        }}
      />
    );
  };

  /** Under a section: why it did not load (with Retry), or why a change was not saved. */
  const sectionNotice = (loadError: string, reload: () => void, saveError = '') => (
    <>
      {loadError ? (
        <View style={styles.notice}>
          <AppText variant="supporting" style={styles.noticeText}>{loadError}</AppText>
          <AppButton label="Retry" variant="secondary" compact onPress={reload} />
        </View>
      ) : null}
      {saveError ? (
        <AppText variant="supporting" accessibilityLiveRegion="polite" style={styles.failed}>
          {saveError}
        </AppText>
      ) : null}
    </>
  );

  const hoursLabel = `${settings.businessHours.start}–${settings.businessHours.end}`;

  const handleSignOutDevices = async () => {
    setRevoking(true);
    await authService.signOutOtherDevices();
    setRevoking(false);
    setSignOutDevicesOpen(false);
  };

  const header = (
    <>
      <ScreenHeader title="Settings" showStatus={false} showBack />
      <BrandBorder />
    </>
  );

  return (
    <ScreenContainer header={header} scrollable>
      <View style={styles.profile}>
        <Avatar name={user?.name || 'Me'} size={38} />
        <View style={styles.profileTexts}>
          <AppText variant="cardTitle" numberOfLines={1}>
            {user?.name || 'Your account'}
          </AppText>
        </View>
      </View>

      {SHOW_LOCAL_ONLY_SETTINGS ? <>
      <Animated.View entering={rise(20)}>
      <SectionHeader title="My status" />
      <SegmentedTabs
        tabs={STATUS_TABS}
        selected={settings.availability}
        onSelect={settings.setAvailability}
      />
      </Animated.View>

      <Animated.View entering={rise(60)}>
      <SectionHeader title="Business hours" />
      <Card padded={false}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Business hours ${settings.businessHours.days}, ${hoursLabel}`}
          onPress={() => setHoursPickerOpen(true)}
          style={({ pressed }) => [styles.hoursRow, pressed && styles.pressed]}
        >
          <AppText variant="cardTitle">{settings.businessHours.days}</AppText>
          <AppText variant="bodyMedium">[{hoursLabel}]</AppText>
        </Pressable>
        <Divider />
        <View style={styles.outOfHours}>
          <AppText variant="cardTitle">Out of hours, calls go to</AppText>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Out of hours destination: ${settings.outOfHoursDestination}`}
            onPress={() => setDestinationPickerOpen(true)}
            style={({ pressed }) => [styles.dropdown, pressed && styles.pressed]}
          >
            <AppText variant="body">{settings.outOfHoursDestination}</AppText>
            <ChevronDown size={18} color={colors.textSecondary} />
          </Pressable>
        </View>
      </Card>
      </Animated.View>
      </> : null}

      <Animated.View entering={rise(100)}>
      <SectionHeader title="Calls" />
      <Card padded={false} style={styles.group}>
        {Platform.OS !== 'web' ? <View style={styles.incomingCallStatus}>
          <AppText variant="cardTitle">Incoming Calls</AppText>
          <AppText variant="supporting">
            {pushReady ? 'Ready' : pushDetail || 'Checking…'}
          </AppText>
          {!pushReady ? <AppButton label={checkingPush ? 'Checking…' : 'Check'}
            disabled={checkingPush} onPress={() => {
              setCheckingPush(true);
              void notificationService.registerRemotePush().then((result) => {
                useCallStore.setState({ pushReady: result.ready, pushDetail: result.detail });
              }).finally(() => setCheckingPush(false));
            }} /> : null}
          {showDiagnostics ? <>
          <AppText variant="supporting">{describeCallPush(callPushDiagnostics)}</AppText>
          {Number(callPushDiagnostics?.last_call_push_at) > 0 ? <AppText variant="supporting">
            Last call push: {new Date(Number(callPushDiagnostics?.last_call_push_at)).toLocaleString()}
          </AppText> : null}
          {callPushDiagnostics ? <AppText variant="supporting">
            Mobile sign-in: {callPushDiagnostics.session_configured ? 'Stored' : 'Missing'} · Notifications: {callPushDiagnostics.notifications_enabled ? 'Allowed' : 'Blocked'} · Full-screen calls: {callPushDiagnostics.full_screen_intent_allowed ? 'Allowed' : 'Not allowed'}
          </AppText> : null}
          </> : null}
          {Platform.OS === 'android' ? <AppButton label="Diagnostics" variant="secondary" compact onPress={() => {
            setCallPushDiagnostics(nativeCallPush.getDiagnostics());
            setShowDiagnostics(true);
          }} /> : null}
        </View> : null}
        <CallForwardingSetting />
        {switchRow('record_calls', 'Record Calls')}
        {switchRow('missed_call_text_back', 'Missed Call Text-Back')}
        {SHOW_LOCAL_ONLY_SETTINGS ? <>
        <Divider />
        <ToggleRow
          title="Ring on mobile and laptop"
          subtitle="A call on one shows on the other"
          value={settings.ringOnMultipleDevices}
          onToggle={settings.toggleRingOnMultipleDevices}
        />
        <Divider />
        <ToggleRow
          title="Hold music"
          subtitle="Calm acoustic loop"
          value={settings.holdMusicEnabled}
          onToggle={settings.toggleHoldMusic}
        />
        <Divider />
        <ToggleRow
          title="Recording notice"
          subtitle="Played at the start of every call"
          value={settings.recordingNoticeEnabled}
          onToggle={settings.toggleRecordingNotice}
        />
        </> : null}
      </Card>
      {sectionNotice(phone.loadErrorFor(CALL_KEYS), phone.reload, phone.saveErrorFor(CALL_KEYS))}
      {phone.stopWarning ? (
        <View style={styles.stopWarning} accessibilityRole="alert" accessibilityLiveRegion="assertive">
          <AppText variant="cardTitle">Active recording stop not confirmed</AppText>
          <AppText variant="supporting">{phone.stopWarning}</AppText>
          <AppButton label="Retry" variant="secondary" compact loading={phone.retrying} onPress={phone.retryStop} />
        </View>
      ) : null}

      <SectionHeader title="Automation" />
      <Card padded={false} style={styles.group}>
        {AUTOMATION.map(([key, title], index) => switchRow(key, title, index > 0))}
      </Card>
      {sectionNotice(phone.loadErrorFor(AUTOMATION_KEYS), phone.reload, phone.saveErrorFor(AUTOMATION_KEYS))}

      <SectionHeader title="App" />
      <Card padded={false} style={styles.group}>
        {connectionsReady ? (
          <SettingsRow
            title="Connections"
            divider={false}
            value={`${connections.filter((c) => c.on).length} of ${connections.length}`}
            onPress={() => setConnectionsOpen(true)}
          />
        ) : (
          <SettingsRow
            title="Connections"
            divider={false}
            loading={capabilities.isFetching}
            value={capabilities.isFetching ? undefined : 'Unavailable'}
          />
        )}
        <SettingsRow title="Alerts" onPress={() => router.push('/alert-settings')} />
        <SettingsRow
          title="Appearance"
          right={
            <View style={styles.appearance}>
              <SegmentedTabs
                tabs={APPEARANCE_TABS}
                selected={isDarkAppearance ? 'black' : 'white'}
                selectedColors={APPEARANCE_FILL}
                compact
                onSelect={(value: Appearance) => {
                  if (value === (isDarkAppearance ? 'black' : 'white')) return;
                  writeAppearance(value);
                  // Colours are fixed per session, so the app restarts once to apply them.
                  // The save goes first: a restart would cut it off and the old colour would come back.
                  void Promise.race([
                    pushPreferences({ appearance: value }),
                    new Promise((resolve) => setTimeout(resolve, 2000)),
                  ]).then(() => reloadAppAsync('Appearance changed')).catch(() => undefined);
                }}
              />
            </View>
          }
        />
        <SettingsRow
          title="Sounds"
          on={settings.soundsEnabled}
          onToggle={() => {
            settings.toggleSounds();
            void pushPreferences({ sounds: !settings.soundsEnabled });
          }}
        />
        <SettingsRow
          title="Haptics"
          on={settings.hapticsEnabled}
          onToggle={() => {
            settings.toggleHaptics();
            void pushPreferences({ haptics: !settings.hapticsEnabled });
          }}
        />
      </Card>
      {sectionNotice(connectionsError, () => void refetchCapabilities())}
      </Animated.View>

      <Animated.View entering={rise(140)}>
      {SHOW_LOCAL_ONLY_SETTINGS ? <>
      <SectionHeader title="Security" />
      <Card>
        <ToggleRow
          title="Two-step sign-in"
          subtitle="Code sent to your work email"
          value={settings.twoStepEnabled}
          onToggle={settings.toggleTwoStep}
        />
      </Card>

      <AppButton
        label="Sign out other devices"
        onPress={() => setSignOutDevicesOpen(true)}
        variant="secondary"
        fullWidth
        style={styles.signOutDevices}
      />
      </> : null}
      <AppButton
        label="Sign Out"
        onPress={() => setSignOutOpen(true)}
        variant="danger"
        compact
        fullWidth
        style={styles.signOut}
      />
        {/* Below the designed page: checks that this phone can ring. */}
        {Platform.OS === 'android' ? <Card padded={false} style={styles.group}><View style={styles.android}>
          <AppText variant="cardTitle">Incoming Calls</AppText>
          <AppText variant="supporting">
            {pushReady ? 'Ready' : pushDetail || 'Checking…'}
          </AppText>
          {!pushReady ? <AppButton label={checkingPush ? 'Checking…' : 'Check'}
            disabled={checkingPush} onPress={() => {
              setCheckingPush(true);
              void notificationService.registerRemotePush().then((result) => {
                useCallStore.setState({ pushReady: result.ready, pushDetail: result.detail });
              }).finally(() => setCheckingPush(false));
            }} /> : null}
          {showDiagnostics ? <>
          <AppText variant="supporting">{describeCallPush(callPushDiagnostics)}</AppText>
          {Number(callPushDiagnostics?.last_call_push_at) > 0 ? <AppText variant="supporting">
            Last call push: {new Date(Number(callPushDiagnostics?.last_call_push_at)).toLocaleString()}
          </AppText> : null}
          {callPushDiagnostics ? <AppText variant="supporting">
            Mobile sign-in: {callPushDiagnostics.session_configured ? 'Stored' : 'Missing'} · Notifications: {callPushDiagnostics.notifications_enabled ? 'Allowed' : 'Blocked'} · Full-screen calls: {callPushDiagnostics.full_screen_intent_allowed ? 'Allowed' : 'Not allowed'}
          </AppText> : null}
          </> : null}
          <AppButton label="Diagnostics" variant="secondary" compact onPress={() => {
            setCallPushDiagnostics(nativeCallPush.getDiagnostics());
            setShowDiagnostics(true);
          }} />
        </View></Card> : null}
      </Animated.View>

      <BottomSheet visible={connectionsOpen} title="Connections" onClose={() => setConnectionsOpen(false)}>
        <Card padded={false} style={styles.group}>
          {connections.map((connection, index) => (
            <SettingsRow
              key={connection.label}
              title={connection.label}
              divider={index > 0}
              value={connection.on ? 'Connected' : 'Disconnected'}
              right={<View style={[styles.dot, { backgroundColor: connection.on ? ACCENT.mint : ACCENT.amber }]} />}
            />
          ))}
        </Card>
        <AppButton label="Close" variant="secondary" compact onPress={() => setConnectionsOpen(false)} style={styles.close} />
      </BottomSheet>
      <OptionPicker
        visible={hoursPickerOpen}
        title="Business hours (Mon–Fri)"
        options={HOUR_PRESETS}
        selected={hoursLabel as (typeof HOUR_PRESETS)[number]}
        onSelect={(value) => {
          const [start, end] = value.split('–');
          settings.setBusinessHours({ days: 'Mon–Fri', start, end });
        }}
        onClose={() => setHoursPickerOpen(false)}
      />
      <OptionPicker
        visible={destinationPickerOpen}
        title="Out of hours, calls go to"
        options={DESTINATIONS}
        selected={settings.outOfHoursDestination}
        onSelect={settings.setOutOfHoursDestination}
        onClose={() => setDestinationPickerOpen(false)}
      />

      <ConfirmationModal
        visible={signOutDevicesOpen}
        title="Sign out other devices?"
        message="Other laptops and phones signed in to your account will be signed out."
        confirmLabel="Sign out devices"
        destructive
        loading={revoking}
        onConfirm={() => void handleSignOutDevices()}
        onCancel={() => setSignOutDevicesOpen(false)}
      />
      <ConfirmationModal
        visible={signOutOpen}
        title="Sign out?"
        message="You will need your email, password and a 6-digit code to sign back in."
        confirmLabel="Sign out"
        destructive
        onConfirm={() => {
          setSignOutOpen(false);
          void logout().finally(() => router.replace('/(auth)/login'));
        }}
        onCancel={() => setSignOutOpen(false)}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  incomingCallStatus: { padding: spacing.md, gap: spacing.xs },
  profile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginTop: spacing.md,
  },
  profileTexts: {
    flex: 1,
    minWidth: 0,
  },
  group: {
    borderRadius: radius.lg,
    overflow: 'hidden',
    // Filled panel, one step off the page colour.
    backgroundColor: colors.lightGrey,
  },
  dot: {
    width: 9,
    height: 9,
    borderRadius: 5,
  },
  close: {
    marginTop: spacing.md,
  },
  stopWarning: {
    marginTop: spacing.sm,
    padding: spacing.md,
    gap: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: ACCENT.red,
  },
  notice: {
    marginTop: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  noticeText: {
    flex: 1,
  },
  failed: {
    marginTop: spacing.sm,
  },
  appearance: {
    width: 148,
  },
  android: {
    gap: spacing.sm,
    padding: spacing.lg,
  },
  hoursRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: spacing.lg,
  },
  pressed: {
    opacity: 0.7,
  },
  outOfHours: {
    padding: spacing.lg,
    gap: spacing.md,
  },
  dropdown: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  signOutDevices: {
    marginTop: spacing.xxl,
  },
  signOut: {
    marginTop: spacing.lg,
    marginBottom: spacing.lg,
  },
});

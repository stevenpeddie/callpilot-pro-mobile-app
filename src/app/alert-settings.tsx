import React, { useEffect } from 'react';
import { StyleSheet, Switch, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { feedback } from '../services/feedback';
import { AlertPrefRow, TOGGLE_COLUMN } from '../components/alerts/AlertPrefRow';
import { StandaloneTabBar } from '../components/layout/BottomTabBar';
import { DetailHeader } from '../components/layout/DetailHeader';
import { ScreenContainer } from '../components/layout/ScreenContainer';
import { AppText } from '../components/ui/AppText';
import { ErrorState } from '../components/ui/ErrorState';
import { LoadingState } from '../components/ui/LoadingState';
import { rise } from '../components/ui/motion';
import { useAlertStore } from '../store/alertStore';
import { colors, fontFamily, layout, radius, spacing } from '../theme';
import { ALERT_TYPES } from '../utils/alertMeta';

const CLIENT_TYPES = ALERT_TYPES.filter((t) => t !== 'jobadder_save_failed');

/**
 * Alert Settings (Go-Live pack, server/alerts/alertSettings.ts): In App /
 * Phone per alert, Whole team / My records, Not Saved locked on, Quiet Hours.
 */
export default function AlertSettingsScreen() {
  const { settings, settingsStatus, loadSettings, updatePref, setQuietHours } = useAlertStore();

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const { quietHours } = settings;

  return (
    <ScreenContainer
      header={<DetailHeader title="Alert Settings" subtitle="Only client alerts. Messages stay in Messages." />}
      footer={<StandaloneTabBar activeName="alerts" />}
      scrollable
      padded={false}
    >
      {settingsStatus === 'loading' || settingsStatus === 'idle' ? (
        <LoadingState label="Loading alert settings…" />
      ) : settingsStatus === 'error' ? (
        <ErrorState description="Could not load your alert settings." onRetry={() => void loadSettings()} />
      ) : (
        <Animated.View entering={rise()}>
          <View style={styles.columns}>
            <AppText variant="sectionTitle" color={colors.textSecondary} style={styles.columnTitle}>
              Client alerts
            </AppText>
            <AppText variant="sectionTitle" color={colors.textSecondary} style={styles.column}>
              In app
            </AppText>
            <AppText variant="sectionTitle" color={colors.textSecondary} style={styles.column}>
              Phone
            </AppText>
          </View>
          {CLIENT_TYPES.map((type) => (
            <AlertPrefRow
              key={type}
              type={type}
              pref={settings.prefs[type]}
              locked={settings.lockedByAdmin.includes(type)}
              onChange={(change) => updatePref(type, change)}
            />
          ))}

          <View style={styles.columns}>
            <AppText variant="sectionTitle" color={colors.textSecondary} style={styles.columnTitle}>
              System
            </AppText>
          </View>
          <AlertPrefRow
            type="jobadder_save_failed"
            pref={settings.prefs.jobadder_save_failed}
            locked
            onChange={() => undefined}
          />

          <View style={styles.quietCard}>
            <View style={styles.quietTexts}>
              <AppText style={styles.quietTitle}>Quiet Hours</AppText>
              <AppText variant="supporting" color={colors.textSecondary}>
                {`${quietHours.from} – ${quietHours.to} · Listed, phone silent`}
              </AppText>
            </View>
            <Switch
              accessibilityLabel="Quiet Hours"
              value={quietHours.on}
              onValueChange={(on) => {
                feedback.press();
                setQuietHours(on);
              }}
              trackColor={{ false: colors.disabled, true: colors.aiBlue }}
              thumbColor="#FFFFFF"
            />
          </View>

          <AppText variant="supporting" color={colors.textSecondary} style={styles.note}>
            Not alerts: documents (sent by email), hours (go to Timesheets), missed calls (on Calls).
          </AppText>
        </Animated.View>
      )}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  columns: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: layout.avatarGap,
    paddingHorizontal: 20,
    paddingTop: spacing.lg,
    paddingBottom: spacing.xs,
  },
  columnTitle: {
    flex: 1,
  },
  column: {
    width: TOGGLE_COLUMN,
    textAlign: 'center',
  },
  quietCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginHorizontal: 20,
    marginTop: spacing.xl,
    padding: spacing.lg,
    borderRadius: radius.lg,
    backgroundColor: colors.lightGrey,
  },
  quietTexts: {
    flex: 1,
    gap: 2,
  },
  quietTitle: {
    fontFamily: fontFamily.extrabold,
    fontSize: 15,
  },
  note: {
    paddingHorizontal: 20,
    paddingTop: spacing.lg,
    paddingBottom: spacing.xl,
  },
});

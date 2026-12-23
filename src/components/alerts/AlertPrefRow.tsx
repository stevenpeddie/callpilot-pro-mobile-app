import React from 'react';
import { Pressable, StyleSheet, Switch, View } from 'react-native';
import { feedback } from '../../services/feedback';
import { ACCENT, colors, fontFamily, layout } from '../../theme';
import { AlertPref, AlertType } from '../../types';
import { ALERT_STYLE } from '../../utils/alertMeta';
import { AppText } from '../ui/AppText';

interface AlertPrefRowProps {
  type: AlertType;
  pref: AlertPref;
  /** Always on: toggles shown on but disabled. */
  locked: boolean;
  onChange: (change: Partial<AlertPref>) => void;
}

export const SCOPE_LABEL = { team: 'Whole team', mine: 'My records' } as const;

/** Toggle column width, shared with the "In App / Phone" column headings. */
export const TOGGLE_COLUMN = 64;

/**
 * Alert Settings row: diamond, alert name, scope line (tap to switch
 * Whole team / My records), then In App and Phone toggles.
 */
export function AlertPrefRow({ type, pref, locked, onChange }: AlertPrefRowProps) {
  const style = ALERT_STYLE[type];
  const scope = SCOPE_LABEL[pref.scope];
  const nextScope = pref.scope === 'team' ? 'mine' : 'team';
  return (
    <View style={styles.row}>
      <View style={[styles.diamond, { backgroundColor: ACCENT[style.accent] }]} />
      <View style={styles.texts}>
        <AppText style={styles.title} numberOfLines={1}>
          {style.settingsTitle}
        </AppText>
        {locked ? (
          <AppText variant="supporting" color={colors.textSecondary}>
            My calls · Always on
          </AppText>
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${style.settingsTitle}: ${scope}. Change to ${SCOPE_LABEL[nextScope]}`}
            onPressIn={feedback.press}
            onPress={() => onChange({ scope: nextScope })}
            hitSlop={8}
            style={({ pressed }) => pressed && styles.pressed}
          >
            <AppText variant="supporting" color={colors.textSecondary}>
              {scope}
            </AppText>
          </Pressable>
        )}
      </View>
      <View style={styles.toggle}>
        <Switch
          accessibilityLabel={`${style.settingsTitle} in app`}
          value={locked || pref.inApp}
          disabled={locked}
          onValueChange={(inApp) => {
            feedback.press();
            onChange({ inApp });
          }}
          trackColor={{ false: colors.disabled, true: colors.aiBlue }}
          thumbColor="#FFFFFF"
        />
      </View>
      <View style={styles.toggle}>
        <Switch
          accessibilityLabel={`${style.settingsTitle} on phone`}
          value={locked || pref.push}
          disabled={locked}
          onValueChange={(push) => {
            feedback.press();
            onChange({ push });
          }}
          trackColor={{ false: colors.disabled, true: colors.aiBlue }}
          thumbColor="#FFFFFF"
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: layout.avatarGap,
    minHeight: 64,
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  diamond: {
    width: 11,
    height: 11,
    borderRadius: 1.5,
    transform: [{ rotate: '45deg' }],
    marginHorizontal: 4,
  },
  texts: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  title: {
    fontFamily: fontFamily.extrabold,
    fontSize: 15,
  },
  pressed: {
    opacity: 0.6,
  },
  toggle: {
    width: TOGGLE_COLUMN,
    alignItems: 'center',
  },
});

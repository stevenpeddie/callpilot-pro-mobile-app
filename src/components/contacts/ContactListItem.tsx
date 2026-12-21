import { Phone } from 'lucide-react-native';
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { feedback } from '../../services/feedback';
import { ACCENT, colors, layout } from '../../theme';
import type { DisplayContact } from '../../utils/contactDisplay';
import { AppText } from '../ui/AppText';
import { Avatar } from '../ui/Avatar';
import { PressableScale } from '../ui/motion';

interface ContactListItemProps {
  row: DisplayContact;
  onPress: () => void;
  onCall: () => void;
}

/** Contacts row (58 pt): one avatar, clean name, "Client · Company", AI Blue call button. */
export function ContactListItem({ row, onPress, onCall }: ContactListItemProps) {
  return (
    <View style={styles.row}>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={`Open record for ${row.name}`}
        onPress={onPress}
        scaleTo={0.98}
        style={styles.main}
      >
        <Avatar name={row.name} initials={row.initials} size={layout.avatar} />
        <View style={styles.texts}>
          <AppText variant="cardTitle" numberOfLines={1}>
            {row.name}
          </AppText>
          <AppText variant="supporting" numberOfLines={1}>
            {row.subtitle}
          </AppText>
        </View>
      </PressableScale>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={`Call ${row.name}`}
        onPressIn={() => feedback.refreshed()}
        onPress={onCall}
        scaleTo={0.95}
        hitSlop={8}
        style={styles.call}
      >
        <Phone size={17} color={colors.onAccent} fill={colors.onAccent} />
      </PressableScale>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    height: layout.row,
    paddingHorizontal: layout.pad,
    gap: layout.avatarGap,
    backgroundColor: colors.background,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  main: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: layout.avatarGap,
  },
  texts: {
    flex: 1,
    minWidth: 0,
  },
  call: {
    width: layout.callBtn,
    height: layout.callBtn,
    borderRadius: layout.callBtn / 2,
    backgroundColor: ACCENT.aiBlue,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

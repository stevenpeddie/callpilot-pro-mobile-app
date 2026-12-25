import { ArrowDownLeft, ArrowUpRight, Phone, Trash2 } from 'lucide-react-native';
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Call, Contact } from '../../types';
import { CALL_ARROW, colors, fontFamily, layout } from '../../theme';
import { formatUk } from '../../utils/formatPhone';
import { CallKind, callDetailLine, callKindOf } from '../../utils/callKind';
import { AppText } from '../ui/AppText';
import { Avatar } from '../ui/Avatar';
import { PressableScale } from '../ui/motion';

interface CallListItemProps {
  call: Call;
  contact?: Contact;
  onPress: () => void;
  onAddUnknown?: () => void;
  onCallBack?: () => void;
  /** Owners and administrators only: a bin on the row; holding the row works too. */
  onDelete?: () => void;
}

/** Contact type shown in the detail line; unknown callers show none. */
const TYPE_LABEL: Record<Contact['category'], string> = {
  candidate: 'Candidate',
  client: 'Client',
  supplier: 'Supplier',
  staff: 'Staff',
};

/** Colour is carried by the arrow only; all writing stays black (white on Black). */
function kindArrow(kind: CallKind): { Icon: typeof ArrowUpRight; color: string } {
  const { direction, colour } = CALL_ARROW[kind];
  return { Icon: direction === 'out' ? ArrowUpRight : ArrowDownLeft, color: colour };
}

function timeLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/**
 * Call row: grey avatar, black name, one-line detail ("Received · Candidate · 4:05")
 * with a small coloured arrow for the call type, time, and a call-back button.
 */
export function CallListItem({ call, contact, onPress, onCallBack, onDelete }: CallListItemProps) {
  // A staff number is never shown under a candidate or client record.
  const linked = call.isStaff ? undefined : contact;
  const name = linked?.name || call.contactName;
  const title = name || formatUk(call.phoneNumber);
  const kind = callKindOf(call);
  const { Icon, color } = kindArrow(kind);
  const detail = callDetailLine(call, linked ? TYPE_LABEL[linked.category] : undefined);

  return (
    <View style={styles.row}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${title}, ${detail}`}
        onPress={onPress}
        onLongPress={onDelete}
        accessibilityHint={onDelete ? 'Hold to delete this call' : undefined}
        style={({ pressed }) => [styles.main, pressed && styles.pressed]}
      >
        <Avatar
          name={name || '#'}
          size={layout.avatar}
          backgroundColor={colors.line}
          textColor={colors.textPrimary}
        />
        <View style={styles.texts}>
          <AppText variant="cardTitle" color={colors.black} numberOfLines={1}>
            {title}
          </AppText>
          <View style={styles.subRow}>
            <Icon size={15} color={color} strokeWidth={2.6} />
            <AppText
              variant="supporting"
              color={colors.black}
              numberOfLines={1}
              ellipsizeMode="tail"
              style={styles.sub}
            >
              {detail}
            </AppText>
          </View>
        </View>
      </Pressable>
      <AppText variant="caption" color={colors.black} style={styles.time}>
        {timeLabel(call.timestamp)}
      </AppText>
      {onDelete ? (
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={`Delete call, ${title}`}
          onPress={onDelete}
          hitSlop={6}
          scaleTo={0.95}
          style={styles.remove}
        >
          <Trash2 size={18} color={colors.textPrimary} />
        </PressableScale>
      ) : null}
      {onCallBack ? (
        <PressableScale
          silent // own dial tone
          accessibilityRole="button"
          accessibilityLabel={`Call ${title}`}
          onPress={onCallBack}
          hitSlop={8}
          scaleTo={0.95}
          style={styles.callBack}
        >
          <Phone size={17} color={colors.onAccent} fill={colors.onAccent} />
        </PressableScale>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: layout.avatarGap,
    minHeight: layout.row,
    paddingVertical: 9,
    paddingHorizontal: layout.pad,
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
  pressed: {
    opacity: 0.6,
  },
  texts: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  subRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  sub: {
    flexShrink: 1,
  },
  time: {
    fontFamily: fontFamily.semibold,
  },
  remove: {
    width: 20,
    marginHorizontal: -7,
    height: layout.callBtn,
    alignItems: 'center',
    justifyContent: 'center',
  },
  callBack: {
    width: layout.callBtn,
    height: layout.callBtn,
    borderRadius: layout.callBtn / 2,
    backgroundColor: colors.aiBlue,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

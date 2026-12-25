import { Phone } from 'lucide-react-native';
import React from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import type { Colleague } from '../../services/callService';
import { ACCENT, colors, layout } from '../../theme';
import { AppText } from '../ui/AppText';
import { Avatar } from '../ui/Avatar';
import { EmptyState } from '../ui/EmptyState';
import { PressableScale } from '../ui/motion';

interface StaffListProps {
  staff: Colleague[];
  search: string;
  /** You are listed, without a call button. */
  myUserId: number | null;
  onEdit: (person: Colleague) => void;
  onCall: (name: string, number: string) => void;
}

/** Contacts > Staff: everyone on the phone system, the same people Transfer lists. */
export function StaffList({ staff, search, myUserId, onEdit, onCall }: StaffListProps) {
  const query = search.trim().toLowerCase();
  const rows = staff.filter((person) => `${person.name} ${person.extension ?? ''}`.toLowerCase().includes(query));
  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      {rows.length === 0 ? <EmptyState title="No staff found" /> : null}
      {rows.map((person) => {
        const { uid, name, extension, number } = person;
        // Signed in now; an older server only says whether they are free.
        const live = person.live ?? person.available;
        const state = live ? 'Live' : person.live === false ? 'Not Live' : 'Busy';
        const isMe = myUserId !== null && person.user_id === myUserId;
        return (
        <View key={uid} style={styles.row}>
          <PressableScale
            silent
            accessibilityRole="button"
            accessibilityLabel={`Edit ${name}`}
            onPress={() => onEdit(person)}
            scaleTo={0.98}
            style={styles.main}
          >
          <Avatar name={name} size={layout.avatar} />
          <View style={styles.texts}>
            <AppText variant="cardTitle" numberOfLines={1}>
              {name}
            </AppText>
            <View style={styles.meta}>
              {typeof live === 'boolean' ? (
                <View style={[styles.dot, { backgroundColor: live ? ACCENT.mint : ACCENT.red }]} />
              ) : null}
              <AppText variant="supporting" numberOfLines={1}>
                {[
                  typeof live === 'boolean' ? state : 'Staff',
                  extension ? `Ext. ${extension}` : '',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </AppText>
            </View>
          </View>
          </PressableScale>
          {number && !isMe ? (
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel={`Call ${name}`}
              onPress={() => onCall(name, number)}
              scaleTo={0.95}
              hitSlop={8}
              style={styles.call}
            >
              <Phone size={17} color={colors.onAccent} fill={colors.onAccent} />
            </PressableScale>
          ) : null}
        </View>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingTop: layout.headerTop,
    paddingBottom: layout.pad,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    height: layout.row,
    paddingHorizontal: layout.pad,
    gap: layout.avatarGap,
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
  meta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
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

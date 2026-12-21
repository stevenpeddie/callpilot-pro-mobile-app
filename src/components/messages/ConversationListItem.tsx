import { User } from 'lucide-react-native';
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Contact, Conversation } from '../../types';
import { CHANNEL_COLOUR, CHANNEL_LABEL, colors, fontFamily, layout } from '../../theme';
import { formatPhone } from '../../utils/formatPhone';
import { formatListTime } from '../../utils/formatTime';
import { displayName } from '../../utils/messageMeta';
import { AppText } from '../ui/AppText';
import { Avatar } from '../ui/Avatar';
import { ChannelPill } from './ChannelPill';

interface ConversationListItemProps {
  conversation: Conversation;
  contact?: Contact;
  onPress: () => void;
}

const AVATAR = layout.avatar;

/**
 * One row per contact: avatar with the channel dot (person icon for unknown
 * numbers), name (bold + blue dot when unread), time, then the channel pill
 * and the latest message ("You: …" when we sent it), and "Hours captured"
 * when the message reported hours.
 */
export function ConversationListItem({ conversation, contact, onPress }: ConversationListItemProps) {
  const isNumber = conversation.contactId.startsWith('+');
  const number = conversation.number || (isNumber ? conversation.contactId : '');
  const known = Boolean(contact?.name || conversation.contactName);
  const name = contact?.name
    ? displayName(contact.name)
    : conversation.contactName
      ? displayName(conversation.contactName)
      : number
        ? formatPhone(number)
        : 'Unknown';
  const preview = `${conversation.lastSender === 'user' ? 'You: ' : ''}${conversation.lastMessagePreview}`;
  const unread = conversation.unreadCount > 0;
  const channel = conversation.channel;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Conversation with ${name}, ${CHANNEL_LABEL[channel]}${unread ? `, ${conversation.unreadCount} unread` : ''}`}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <View>
        {known ? (
          <Avatar name={name} size={AVATAR} backgroundColor={colors.line} textColor={colors.black} />
        ) : (
          <View style={styles.unknown}>
            <User size={20} color={colors.textMuted} fill={colors.textMuted} />
          </View>
        )}
        <View style={[styles.channelDot, { backgroundColor: CHANNEL_COLOUR[channel] }]} />
      </View>
      <View style={styles.texts}>
        <View style={styles.topRow}>
          <AppText numberOfLines={1} style={[styles.name, unread && styles.nameUnread]}>
            {name}
          </AppText>
          <AppText style={styles.time} color={colors.textSecondary}>
            {formatListTime(conversation.lastMessageAt)}
          </AppText>
        </View>
        <View style={styles.bottomRow}>
          <ChannelPill channel={channel} />
          <AppText variant="supporting" numberOfLines={1} style={styles.preview} color={colors.textSecondary}>
            {preview}
          </AppText>
          {unread ? <View style={styles.dot} accessibilityElementsHidden /> : null}
        </View>
        {conversation.hoursCaptured ? (
          <AppText style={styles.hours} color={colors.mintText}>
            Hours captured
          </AppText>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: layout.avatarGap,
    minHeight: layout.messageRow,
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  pressed: {
    opacity: 0.6,
  },
  unknown: {
    width: AVATAR,
    height: AVATAR,
    borderRadius: AVATAR / 2,
    backgroundColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  channelDot: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: layout.channelDot,
    height: layout.channelDot,
    borderRadius: layout.channelDot / 2,
    borderWidth: 2,
    borderColor: colors.background,
  },
  texts: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  name: {
    flex: 1,
    fontFamily: fontFamily.bold,
    fontSize: layout.name,
  },
  nameUnread: {
    fontFamily: fontFamily.extrabold,
  },
  time: {
    fontFamily: fontFamily.medium,
    fontSize: 12,
  },
  bottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  preview: {
    flex: 1,
    fontSize: layout.sub,
  },
  dot: {
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: colors.aiBlue,
  },
  hours: {
    fontFamily: fontFamily.bold,
    fontSize: 12,
  },
});

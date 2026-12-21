import React from 'react';
import { StyleSheet, View } from 'react-native';
import { CHANNEL_COLOUR, CHANNEL_LABEL, colors, fontFamily } from '../../theme';
import { MessageChannel } from '../../types';
import { AppText } from '../ui/AppText';

/** WhatsApp Mint, SMS AI Blue, Email Amber: a filled pill with white writing. */
export function ChannelPill({ channel }: { channel: MessageChannel }) {
  return (
    <View style={[styles.pill, { backgroundColor: CHANNEL_COLOUR[channel] }]}>
      <AppText style={styles.label} color={colors.onAccent}>
        {CHANNEL_LABEL[channel]}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    borderRadius: 6,
    paddingHorizontal: 6,
  },
  label: {
    fontFamily: fontFamily.bold,
    fontSize: 10.5,
    lineHeight: 17,
  },
});

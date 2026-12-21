import { User } from 'lucide-react-native';
import React, { useState } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { colors, fontFamily } from '../../theme';
import { getInitials } from '../../utils/getInitials';
import { AppText } from './AppText';

interface AvatarProps {
  name: string;
  /** Precomputed initials (contactDisplay); "" shows the person icon. */
  initials?: string;
  size?: number;
  backgroundColor?: string;
  textColor?: string;
  imageUri?: string;
  onPress?: () => void;
}

/** One avatar only: photo, else initials, else a person icon. */
export function Avatar({
  name,
  initials,
  size = 44,
  backgroundColor = colors.avatarBg,
  textColor = colors.onAccent,
  imageUri,
  onPress,
}: AvatarProps) {
  const [imageFailed, setImageFailed] = useState(false);
  const text = initials ?? getInitials(name);
  const circle = {
    width: size,
    height: size,
    borderRadius: size / 2,
    backgroundColor,
  };
  const fontSize = Math.round(size * 0.32);
  const content = imageUri && !imageFailed ? (
    <Image source={{ uri: imageUri }} style={[circle, styles.image]} onError={() => setImageFailed(true)} />
  ) : !text || text === '#' ? (
    <View style={[styles.circle, circle]}>
      <User size={Math.round(size * 0.48)} color={textColor} />
    </View>
  ) : (
    <View style={[styles.circle, circle]}>
      <AppText
        color={textColor}
        numberOfLines={1}
        // lineHeight must scale with the font: the default body line height
        // (21) clips the initials on large avatars (call screens).
        style={{
          fontSize,
          lineHeight: Math.round(fontSize * 1.25),
          fontFamily: fontFamily.extrabold,
          textAlign: 'center',
          includeFontPadding: false,
        }}
      >
        {text}
      </AppText>
    </View>
  );

  if (!onPress) return content;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Open ${name}`}
      onPress={onPress}
      style={({ pressed }) => pressed && styles.pressed}
    >
      {content}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  circle: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  image: {
    resizeMode: 'cover',
  },
  pressed: {
    opacity: 0.7,
  },
});

import React from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, View } from 'react-native';
import Animated, { Easing, ReduceMotion, SlideInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, isDarkAppearance, radius, spacing } from '../../theme';
import { AppText } from './AppText';
import { STANDARD_MS } from './motion';

interface BottomSheetProps {
  visible: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}

const enter =
  Platform.OS === 'web'
    ? undefined
    : SlideInDown.duration(STANDARD_MS).easing(Easing.bezier(0.22, 1, 0.36, 1)).reduceMotion(ReduceMotion.System);

/** Slides up from the bottom and stays above the keyboard. */
export function BottomSheet({ visible, title, onClose, children }: BottomSheetProps) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <KeyboardAvoidingView
        style={[styles.flex, styles.backdrop]}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <Pressable style={styles.flex} onPress={onClose} accessibilityLabel="Close" />
        {visible ? (
          <SheetBody title={title}>{children}</SheetBody>
        ) : null}
      </KeyboardAvoidingView>
    </Modal>
  );
}

function SheetBody({ title, children }: Pick<BottomSheetProps, 'title' | 'children'>) {
  const insets = useSafeAreaInsets();
  return (
    <Animated.View entering={enter} style={[styles.sheet, { paddingBottom: insets.bottom + spacing.md }]}>
      <View style={styles.handle} />
      <AppText variant="heading" align="center" style={styles.title}>
        {title}
      </AppText>
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  backdrop: {
    backgroundColor: 'rgba(0,0,0,0.6)',
  },
  sheet: {
    // One step lighter than the black screen behind it, so the edge shows.
    backgroundColor: isDarkAppearance ? '#121212' : colors.surface,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
  },
  handle: {
    alignSelf: 'center',
    width: 36,
    height: 5,
    borderRadius: 3,
    backgroundColor: colors.disabled,
    marginBottom: spacing.md,
  },
  title: {
    fontSize: 18,
    lineHeight: 24,
    marginBottom: spacing.md,
  },
});

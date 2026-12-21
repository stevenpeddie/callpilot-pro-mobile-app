import { AlertCircle } from 'lucide-react-native';
import React, { useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Switch,
  TextInput,
  View,
} from 'react-native';
import Animated, { Easing, ReduceMotion, SlideInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { feedback } from '../../services/feedback';
import { ACCENT, colors, fontFamily, radius, spacing } from '../../theme';
import { AppButton } from '../ui/AppButton';
import { AppText } from '../ui/AppText';
import { STANDARD_MS, useShake } from '../ui/motion';

interface ChangeNumberSheetProps {
  visible: boolean;
  name: string;
  /** Current number, already formatted for display. */
  current: string;
  onClose: () => void;
  /** Rejects when the CRM / ATS did not save the number. */
  onSave: (mobile: string, keepOld: boolean) => Promise<void>;
}

const VALID = /^\+?[0-9 ]{10,16}$/;

const sheetEnter =
  Platform.OS === 'web'
    ? undefined
    : SlideInDown.duration(STANDARD_MS).easing(Easing.bezier(0.22, 1, 0.36, 1)).reduceMotion(ReduceMotion.System);

/** Record > Change: slides up, saves the new mobile straight to the CRM / ATS. */
export function ChangeNumberSheet({ visible, onClose, ...rest }: ChangeNumberSheetProps) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <KeyboardAvoidingView style={[styles.flex, styles.backdrop]} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable style={styles.flex} onPress={onClose} accessibilityLabel="Close" />
        {visible ? <SheetBody onClose={onClose} {...rest} /> : null}
      </KeyboardAvoidingView>
    </Modal>
  );
}

function SheetBody({ name, current, onClose, onSave }: Omit<ChangeNumberSheetProps, 'visible'>) {
  const insets = useSafeAreaInsets();
  const [mobile, setMobile] = useState('');
  const [keepOld, setKeepOld] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { style: shakeStyle, shake } = useShake();

  const fail = (message: string) => {
    setError(message);
    feedback.error();
    shake();
  };

  const save = async () => {
    const value = mobile.trim();
    if (!VALID.test(value)) {
      fail('Enter the full mobile number.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave(value, Boolean(current) && keepOld);
      onClose();
    } catch {
      fail('Not saved to the CRM / ATS. Try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Animated.View entering={sheetEnter} style={[styles.sheet, { paddingBottom: insets.bottom + spacing.lg }]}>
      <View style={styles.handle} />
      <AppText variant="heading">Change Number</AppText>
      <AppText variant="supporting" color={colors.textMuted}>
        {name} · saved to the CRM / ATS straight away
      </AppText>

      <AppText variant="sectionTitle" color={colors.textMuted} style={styles.fieldLabel}>
        New mobile
      </AppText>
      <Animated.View style={shakeStyle}>
        <TextInput
          value={mobile}
          onChangeText={(text) => {
            setMobile(text);
            if (error) setError(null);
          }}
          keyboardType="phone-pad"
          autoFocus
          placeholder="07…"
          placeholderTextColor={colors.textMuted}
          accessibilityLabel="New mobile"
          returnKeyType="done"
          onSubmitEditing={() => void save()}
          style={[styles.input, error ? styles.inputError : null]}
        />
      </Animated.View>
      {error ? (
        <View style={styles.errorRow} accessibilityLiveRegion="assertive">
          <AlertCircle size={15} color={ACCENT.red} />
          <AppText variant="supporting">{error}</AppText>
        </View>
      ) : null}

      {current ? (
        <View style={styles.keepRow}>
          <AppText variant="body" style={styles.keepText}>
            Keep {current} as other phone
          </AppText>
          <Switch
            accessibilityLabel={`Keep ${current} as other phone`}
            value={keepOld}
            onValueChange={setKeepOld}
            trackColor={{ false: colors.disabled, true: ACCENT.aiBlue }}
            thumbColor="#FFFFFF"
          />
        </View>
      ) : null}

      <View style={styles.actions}>
        <AppButton label="Cancel" variant="secondary" onPress={onClose} disabled={saving} style={styles.action} />
        <AppButton
          label="Save"
          onPress={() => void save()}
          loading={saving}
          disabled={!mobile.trim()}
          style={styles.action}
        />
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  backdrop: {
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.sm,
    gap: 2,
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 5,
    borderRadius: 3,
    backgroundColor: colors.line,
    marginBottom: spacing.md,
  },
  fieldLabel: {
    marginTop: spacing.lg,
    marginBottom: spacing.xs,
  },
  input: {
    height: 48,
    borderWidth: 2,
    borderColor: ACCENT.aiBlue,
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
    fontFamily: fontFamily.bold,
    fontSize: 18,
    color: colors.textPrimary,
  },
  inputError: {
    borderColor: ACCENT.red,
  },
  errorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: spacing.sm,
  },
  keepRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    marginTop: spacing.lg,
  },
  keepText: {
    flex: 1,
  },
  actions: {
    flexDirection: 'row',
    gap: spacing.md,
    marginTop: spacing.xl,
  },
  action: {
    flex: 1,
  },
});

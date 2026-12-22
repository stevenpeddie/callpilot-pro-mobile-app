import { AlertCircle } from 'lucide-react-native';
import React, { useRef, useState } from 'react';
import { StyleSheet, TextInput, TextInputProps, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { feedback } from '../../services/feedback';
import { ACCENT, colors, fontFamily, radius, spacing } from '../../theme';
import { contactFormError, type ContactField, type ContactForm } from '../../utils/contactEdit';
import { AppButton } from '../ui/AppButton';
import { AppText } from '../ui/AppText';
import { BottomSheet } from '../ui/BottomSheet';
import { useShake } from '../ui/motion';
import { SegmentedTabs } from '../ui/SegmentedTabs';
import { SettingsRow } from '../ui/SettingsRow';

export type NewContactKind = 'candidate' | 'client';

export interface ContactFormResult {
  form: ContactForm;
  /** Keep the old number as the other phone (edit only). */
  keepOld: boolean;
  /** Add only. */
  kind: NewContactKind;
}

interface ContactFormSheetProps {
  visible: boolean;
  mode: 'edit' | 'add';
  initial: ContactForm;
  /** Candidates have no company line. */
  showCompany?: boolean;
  onClose: () => void;
  /** Rejects with a readable message when the CRM / ATS did not save it. */
  onSave: (result: ContactFormResult) => Promise<void>;
}

const KINDS: { key: NewContactKind; label: string }[] = [
  { key: 'candidate', label: 'Candidate' },
  { key: 'client', label: 'Client' },
];
const KIND_FILL = { candidate: ACCENT.aiBlue, client: ACCENT.aiBlue };

const FIELDS: { key: ContactField; label: string; input: TextInputProps }[] = [
  { key: 'name', label: 'Name', input: { autoCapitalize: 'words', autoComplete: 'off', placeholder: 'Full name' } },
  { key: 'company', label: 'Company', input: { autoCapitalize: 'words', autoComplete: 'off', placeholder: 'Company name' } },
  {
    key: 'email',
    label: 'Email',
    input: { keyboardType: 'email-address', autoCapitalize: 'none', autoCorrect: false, autoComplete: 'off', placeholder: 'name@company.com' },
  },
  { key: 'phone', label: 'Mobile', input: { keyboardType: 'phone-pad', autoComplete: 'off', placeholder: '07700 900000' } },
];

/** Record > Edit, and Calls > Add Contact: name, company, email and mobile in one place. */
export function ContactFormSheet({ visible, mode, onClose, ...rest }: ContactFormSheetProps) {
  return (
    <BottomSheet visible={visible} title={mode === 'edit' ? 'Edit Contact' : 'Add Contact'} onClose={onClose}>
      <FormBody mode={mode} onClose={onClose} {...rest} />
    </BottomSheet>
  );
}

function FormBody({ mode, initial, showCompany = true, onClose, onSave }: Omit<ContactFormSheetProps, 'visible'>) {
  const [form, setForm] = useState(initial);
  const [kind, setKind] = useState<NewContactKind>('candidate');
  const [keepOld, setKeepOld] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<{ field?: ContactField; message: string } | null>(null);
  const inputs = useRef<Partial<Record<ContactField, { focus: () => void } | null>>>({});
  const { style: shakeStyle, shake } = useShake();

  const company = mode === 'add' ? kind === 'client' : showCompany;
  const fields = FIELDS.filter((field) => field.key !== 'company' || company);
  const numberChanged = mode === 'edit' && Boolean(initial.phone) && form.phone.trim() !== initial.phone;
  const dirty = mode === 'add' || fields.some(({ key }) => form[key].trim() !== initial[key]);

  const fail = (next: { field?: ContactField; message: string }) => {
    setError(next);
    feedback.error();
    shake();
  };

  const save = async () => {
    if (saving) return;
    const value = company ? form : { ...form, company: initial.company };
    const problem = contactFormError(value, mode === 'edit' ? initial : undefined);
    if (problem) {
      fail(problem);
      inputs.current[problem.field]?.focus();
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave({ form: value, keepOld: numberChanged && keepOld, kind });
      onClose();
    } catch (failure) {
      fail({ message: failure instanceof Error && failure.message ? failure.message : 'Not saved to the CRM / ATS. Try again.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      {mode === 'add' ? (
        <View style={styles.kind}>
          <SegmentedTabs tabs={KINDS} selected={kind} onSelect={setKind} selectedColors={KIND_FILL} compact />
        </View>
      ) : null}
      <Animated.View style={[styles.group, shakeStyle]}>
        {fields.map(({ key, label, input }, index) => {
          const next = fields[index + 1]?.key;
          return (
            <View key={key} style={[styles.row, index > 0 && styles.divider]}>
              <AppText style={styles.label}>{label}</AppText>
              <TextInput
                {...input}
                ref={(node) => {
                  inputs.current[key] = node;
                }}
                value={form[key]}
                onChangeText={(value) => {
                  setForm((current) => ({ ...current, [key]: value }));
                  if (error) setError(null);
                }}
                editable={!saving}
                autoFocus={index === 0}
                accessibilityLabel={label}
                placeholderTextColor={colors.textMuted}
                selectionColor={ACCENT.aiBlue}
                returnKeyType={next ? 'next' : 'done'}
                submitBehavior={next ? 'submit' : 'blurAndSubmit'}
                onSubmitEditing={() => (next ? inputs.current[next]?.focus() : void save())}
                style={styles.input}
              />
              {error?.field === key ? <AlertCircle size={18} color={ACCENT.red} /> : null}
            </View>
          );
        })}
        {numberChanged ? (
          <SettingsRow
            title="Keep Old Number"
            value={initial.phone}
            on={keepOld}
            onToggle={() => setKeepOld((value) => !value)}
          />
        ) : null}
      </Animated.View>
      {error ? (
        <View style={styles.error} accessibilityLiveRegion="assertive">
          <AlertCircle size={15} color={ACCENT.red} />
          <AppText variant="supporting" style={styles.errorText}>
            {error.message}
          </AppText>
        </View>
      ) : null}
      <View style={styles.actions}>
        <AppButton label="Cancel" variant="secondary" compact onPress={onClose} disabled={saving} style={styles.action} />
        <AppButton label="Save" compact onPress={() => void save()} loading={saving} disabled={!dirty} style={styles.action} />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  kind: {
    marginBottom: spacing.md,
  },
  group: {
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.lg,
    backgroundColor: colors.background,
    overflow: 'hidden',
  },
  row: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
  },
  divider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.divider,
  },
  label: {
    width: 88,
    fontFamily: fontFamily.semibold,
    fontSize: 14,
    lineHeight: 20,
  },
  input: {
    flex: 1,
    alignSelf: 'stretch',
    paddingVertical: 0,
    fontFamily: fontFamily.medium,
    fontSize: 15,
    color: colors.textPrimary,
  },
  error: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: spacing.sm,
    paddingHorizontal: spacing.xs,
  },
  errorText: {
    flex: 1,
  },
  actions: {
    flexDirection: 'row',
    gap: spacing.md,
    marginTop: spacing.md,
  },
  action: {
    flex: 1,
  },
});

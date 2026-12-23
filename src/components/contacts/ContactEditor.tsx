import { AlertCircle, Minus, Plus } from 'lucide-react-native';
import React, { useRef, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, TextInput, TextInputProps, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { feedback } from '../../services/feedback';
import { ACCENT, colors, fontFamily, radius, spacing } from '../../theme';
import { initials } from '../../utils/contactDisplay';
import { contactChanges, contactFormError, FIELD_LABEL, socialName, socialUrl, tidyField, type ContactField, type ContactForm } from '../../utils/contactEdit';
import { staffFormError } from '../../services/staffService';
import { AppButton } from '../ui/AppButton';
import { AppText } from '../ui/AppText';
import { Avatar } from '../ui/Avatar';
import { BrandBorder } from '../ui/BrandBorder';
import { PressableScale, useShake } from '../ui/motion';
import { SegmentedTabs } from '../ui/SegmentedTabs';

export type NewContactKind = 'candidate' | 'client';

interface ContactEditorProps {
  visible: boolean;
  mode: 'edit' | 'add';
  initial: ContactForm;
  /** Edit only: a client's company shows as Client Name. */
  initialKind?: NewContactKind;
  /** Our own team: no company, social media or address. */
  staff?: boolean;
  /** Where a save goes, when it is not the daily CRM / ATS update. */
  syncNote?: string;
  onClose: () => void;
  /** Rejects with a readable message when CallPilot did not save it. */
  onSave: (form: ContactForm, kind: NewContactKind) => Promise<void>;
  /** Edit only. */
  onDelete?: () => void;
  /** Popups shown on top of the editor. */
  children?: React.ReactNode;
}

const KINDS: { key: NewContactKind; label: string }[] = [
  { key: 'candidate', label: 'Candidate' },
  { key: 'client', label: 'Client' },
];
const KIND_FILL = { candidate: ACCENT.aiBlue, client: ACCENT.aiBlue };

const INPUT: Partial<Record<ContactField, TextInputProps>> = {
  firstName: { maxLength: 50 },
  lastName: { maxLength: 50 },
  company: { maxLength: 255 },
  jobTitle: { maxLength: 255 },
  street: { maxLength: 1000 },
  mobile: { keyboardType: 'phone-pad' },
  workPhone: { keyboardType: 'phone-pad' },
  email: { maxLength: 100, keyboardType: 'email-address', autoCapitalize: 'none', autoCorrect: false },
  social: { keyboardType: 'url', autoCapitalize: 'none', autoCorrect: false, placeholder: 'linkedin.com/in/name' },
  postcode: { autoCapitalize: 'characters', autoCorrect: false },
};

type Group = 'mobile' | 'workPhone' | 'email' | 'social' | 'address';

const NAME: ContactField[] = ['firstName', 'lastName', 'company', 'jobTitle'];
const ADDRESS: ContactField[] = ['street', 'city', 'postcode', 'country'];

/** Full-screen contact page, laid out like the phone's own Contacts app. */
export function ContactEditor({ visible, onClose, children, ...rest }: ContactEditorProps) {
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="fullScreen" onRequestClose={onClose}>
      {visible ? <Editor onClose={onClose} {...rest} /> : null}
      {children}
    </Modal>
  );
}

function Editor({ mode, initial, initialKind = 'candidate', staff = false, syncNote = 'Changes go to the CRM / ATS once a day.', onClose, onSave, onDelete }: Omit<ContactEditorProps, 'visible' | 'children'>) {
  const insets = useSafeAreaInsets();
  const [form, setForm] = useState(initial);
  const [kind, setKind] = useState<NewContactKind>(initialKind);
  const [open, setOpen] = useState<Partial<Record<Group, boolean>>>({
    mobile: Boolean(initial.mobile),
    workPhone: Boolean(initial.workPhone),
    email: Boolean(initial.email),
    social: Boolean(initial.social),
    address: ADDRESS.some((field) => Boolean(initial[field])),
  });
  const [justAdded, setJustAdded] = useState<ContactField | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<{ field?: ContactField; message: string } | null>(null);
  const inputs = useRef<Partial<Record<ContactField, { focus: () => void } | null>>>({});
  const { style: shakeStyle, shake } = useShake();
  const dirty = Object.keys(contactChanges(form, initial)).length > 0;
  const name = `${form.firstName} ${form.lastName}`.trim();

  const labelFor = (key: ContactField) => (key === 'company' && kind === 'client' ? 'Client Name' : FIELD_LABEL[key]);

  const set = (field: ContactField, value: string) => {
    setForm((current) => ({ ...current, [field]: value }));
    if (error) setError(null);
  };

  const add = (group: Group) => {
    setOpen((current) => ({ ...current, [group]: true }));
    setJustAdded(group === 'address' ? 'street' : group);
  };

  const remove = (group: Group) => {
    setOpen((current) => ({ ...current, [group]: false }));
    const cleared = Object.fromEntries((group === 'address' ? ADDRESS : [group]).map((field) => [field, '']));
    setForm((current) => ({ ...current, ...cleared }));
    if (error) setError(null);
  };

  const fail = (next: { field?: ContactField; message: string }) => {
    setError(next);
    feedback.error();
    shake();
  };

  const save = async () => {
    if (saving) return;
    const problem = (staff ? staffFormError : contactFormError)(form, mode === 'edit' ? initial : undefined);
    if (problem) {
      if (problem.field === 'mobile' && !open.mobile) add('mobile');
      fail(problem);
      inputs.current[problem.field]?.focus();
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave(form, kind);
      onClose();
    } catch (failure) {
      fail({ message: failure instanceof Error && failure.message ? failure.message : 'Not saved. Try again.' });
    } finally {
      setSaving(false);
    }
  };

  const field = (key: ContactField, divider: boolean, removeGroup?: Exclude<Group, 'address'>) => (
    <View key={key} style={[styles.row, divider && styles.divider]}>
      {removeGroup ? <RoundButton kind="remove" label={`Remove ${FIELD_LABEL[key]}`} onPress={() => remove(removeGroup)} /> : null}
      <AppText style={removeGroup ? styles.shortLabel : styles.label} numberOfLines={1} adjustsFontSizeToFit>
        {key === 'social' && socialUrl(form.social) ? socialName(form.social) : labelFor(key)}
      </AppText>
      <TextInput
        autoCapitalize="words"
        autoComplete="off"
        placeholder="Add"
        {...INPUT[key]}
        ref={(node) => {
          inputs.current[key] = node;
        }}
        value={form[key]}
        onChangeText={(value) => set(key, value)}
        onBlur={() => setForm((current) => ({ ...current, [key]: tidyField(key, current[key]) }))}
        editable={!saving}
        autoFocus={justAdded === key}
        placeholderTextColor={colors.textMuted}
        selectionColor={ACCENT.aiBlue}
        accessibilityLabel={labelFor(key)}
        style={styles.input}
      />
      {error?.field === key ? <AlertCircle size={18} color={ACCENT.red} /> : null}
    </View>
  );

  const addRow = (group: Group, label: string, divider: boolean) => (
    <PressableScale
      key={group}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() => add(group)}
      scaleTo={0.99}
      style={[styles.row, divider && styles.divider]}
    >
      <RoundIcon kind="add" />
      <AppText style={styles.addLabel}>{label}</AppText>
    </PressableScale>
  );

  return (
    <KeyboardAvoidingView style={styles.page} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={{ paddingTop: insets.top }}>
        <View style={styles.header}>
          <AppButton label="Cancel" variant="secondary" compact onPress={onClose} disabled={saving} style={styles.headerButton} />
          <AppText style={styles.title}>{staff ? 'Edit Staff' : mode === 'edit' ? 'Edit Contact' : 'New Contact'}</AppText>
          <AppButton label="Save" compact onPress={() => void save()} loading={saving} disabled={!dirty} style={styles.headerButton} />
        </View>
        <BrandBorder />
      </View>
      <ScrollView
        style={styles.flex}
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + spacing.xl }]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.avatar}>
          <Avatar name={name || 'New'} initials={initials(name)} size={72} />
        </View>
        {mode === 'add' ? (
          <SegmentedTabs tabs={KINDS} selected={kind} onSelect={setKind} selectedColors={KIND_FILL} compact />
        ) : null}
        {error ? (
          <Animated.View style={[styles.error, shakeStyle]} accessibilityLiveRegion="assertive">
            <AlertCircle size={18} color={ACCENT.red} />
            <AppText style={styles.errorText}>{error.message}</AppText>
          </Animated.View>
        ) : null}

        <View style={styles.group}>{NAME.filter((key) => !staff || key !== 'company').map((key, index) => field(key, index > 0))}</View>

        <View style={styles.group}>
          {open.mobile ? field('mobile', false, 'mobile') : addRow('mobile', 'Add Mobile', false)}
          {open.workPhone ? field('workPhone', true, 'workPhone') : addRow('workPhone', 'Add Office Number', true)}
          {open.email ? field('email', true, 'email') : addRow('email', 'Add Email', true)}
          {staff ? null : open.social ? field('social', true, 'social') : addRow('social', 'Add Social Media', true)}
        </View>

        {staff ? null : <View style={styles.group}>
          {open.address ? (
            <>
              <View style={styles.row}>
                <RoundButton kind="remove" label="Remove Address" onPress={() => remove('address')} />
                <AppText style={styles.addLabel}>Address</AppText>
              </View>
              {ADDRESS.map((key) => field(key, true))}
            </>
          ) : (
            addRow('address', 'Add Address', false)
          )}
        </View>}

        {staff ? null : <View style={[styles.group, styles.noteGroup]}>
          <AppText style={styles.addLabel}>Add Note</AppText>
          <TextInput
            value={form.note}
            onChangeText={(value) => set('note', value)}
            editable={!saving}
            multiline
            maxLength={10000}
            placeholder="Saved to the record"
            placeholderTextColor={colors.textMuted}
            selectionColor={ACCENT.aiBlue}
            accessibilityLabel="Note"
            style={styles.note}
          />
        </View>}

        <View style={styles.sync}>
          <View style={styles.syncDot} />
          <AppText variant="supporting">{syncNote}</AppText>
        </View>

        {onDelete ? (
          <AppButton label="Delete Contact" variant="danger" compact onPress={onDelete} disabled={saving} fullWidth />
        ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function RoundIcon({ kind }: { kind: 'add' | 'remove' }) {
  const Icon = kind === 'add' ? Plus : Minus;
  return (
    <View style={[styles.round, { backgroundColor: kind === 'add' ? ACCENT.mint : ACCENT.red }]}>
      <Icon size={15} color={colors.onAccent} strokeWidth={3} />
    </View>
  );
}

function RoundButton({ kind, label, onPress }: { kind: 'add' | 'remove'; label: string; onPress: () => void }) {
  return (
    <PressableScale accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={12} scaleTo={0.9}>
      <RoundIcon kind={kind} />
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  page: {
    flex: 1,
    backgroundColor: colors.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  headerButton: {
    width: 88,
    minHeight: 38,
    paddingHorizontal: 0,
    paddingVertical: 0,
  },
  title: {
    fontFamily: fontFamily.extrabold,
    fontSize: 17,
    lineHeight: 22,
  },
  content: {
    padding: spacing.lg,
    gap: spacing.md,
  },
  avatar: {
    alignItems: 'center',
  },
  group: {
    borderRadius: radius.lg,
    backgroundColor: colors.lightGrey,
    overflow: 'hidden',
  },
  row: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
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
  shortLabel: {
    width: 58,
    fontFamily: fontFamily.semibold,
    fontSize: 14,
    lineHeight: 20,
  },
  addLabel: {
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
  round: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  noteGroup: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    gap: 4,
  },
  note: {
    minHeight: 40,
    paddingVertical: 0,
    fontFamily: fontFamily.medium,
    fontSize: 15,
    lineHeight: 21,
    color: colors.textPrimary,
    textAlignVertical: 'top',
  },
  error: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: ACCENT.red,
  },
  errorText: {
    flex: 1,
    fontFamily: fontFamily.semibold,
    fontSize: 14,
    lineHeight: 20,
  },
  sync: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  syncDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: ACCENT.aiBlue,
  },
});

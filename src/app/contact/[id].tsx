import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ExternalLink, Pencil, Star } from 'lucide-react-native';
import React, { useState } from 'react';
import { Alert, Linking, Pressable, StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { ContactEditor } from '../../components/contacts/ContactEditor';
import { DocumentRow } from '../../components/contacts/DocumentRow';
import { RecordActions } from '../../components/contacts/RecordActions';
import { StandaloneTabBar } from '../../components/layout/BottomTabBar';
import { DetailHeader } from '../../components/layout/DetailHeader';
import { ScreenContainer } from '../../components/layout/ScreenContainer';
import { AppText } from '../../components/ui/AppText';
import { Avatar } from '../../components/ui/Avatar';
import { Card } from '../../components/ui/Card';
import { ConfirmationModal } from '../../components/ui/ConfirmationModal';
import { Divider } from '../../components/ui/Divider';
import { EmptyState } from '../../components/ui/EmptyState';
import { IconButton } from '../../components/ui/IconButton';
import { LoadingState } from '../../components/ui/LoadingState';
import { PressableScale, rise } from '../../components/ui/motion';
import { SectionHeader } from '../../components/ui/SectionHeader';
import { isOwner, useCapabilities } from '../../hooks/useCapabilities';
import { useCommunications } from '../../hooks/useCommunications';
import { openPrivateFile } from '../../services/attachments';
import { contactService } from '../../services/contactService';
import { feedback } from '../../services/feedback';
import { ACCENT, colors, fontFamily, layout, radius, spacing } from '../../theme';
import { ATSDocument } from '../../types';
import {
  cleanName,
  contactSubtitle,
  initials,
  isNumberChangeOpen,
  numberChangeText,
} from '../../utils/contactDisplay';
import { contactToForm, socialName, socialUrl, type ContactForm } from '../../utils/contactEdit';

export default function ContactRecordScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { startCall, openConversation, composeEmail } = useCommunications();
  // Optimistic favourite state; null = follow the loaded record.
  const [favouriteOverride, setFavouriteOverride] = useState<boolean | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const mayDelete = isOwner(useCapabilities());
  // Number restored by Undo until the record reloads.
  const [phoneOverride, setPhoneOverride] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const [undoing, setUndoing] = useState(false);
  const [undoFailed, setUndoFailed] = useState(false);
  const [openingDocId, setOpeningDocId] = useState<string | null>(null);

  // One request returns the contact plus its ATS documents.
  const { data: record, isLoading: recordLoading } = useQuery({
    queryKey: ['contact-record', id],
    queryFn: () => contactService.getContactRecord(id ?? ''),
    enabled: Boolean(id),
  });
  const loaded = record?.contact;
  const documents = record?.documents;

  if (recordLoading) {
    return (
      <ScreenContainer header={<DetailHeader title="Record" />} footer={<StandaloneTabBar activeName="contacts" />}>
        <LoadingState label="Loading record…" />
      </ScreenContainer>
    );
  }

  if (!loaded) {
    return (
      <ScreenContainer header={<DetailHeader title="Record" />} footer={<StandaloneTabBar activeName="contacts" />}>
        <EmptyState
          title="Contact not found"
          description="This record is not in your ATS."
          actionLabel="Back to contacts"
          onAction={() => router.replace('/(tabs)/contacts')}
        />
      </ScreenContainer>
    );
  }

  const contact = phoneOverride ? { ...loaded, phone: phoneOverride, mobile: phoneOverride } : loaded;
  const name = cleanName(contact.name) || contact.name;
  const numberChange = contact.numberChange;
  const showBanner = !bannerDismissed && isNumberChangeOpen(numberChange);

  const refreshContact = () => {
    void queryClient.invalidateQueries({ queryKey: ['contacts'] });
    void queryClient.invalidateQueries({ queryKey: ['contact', contact.id] });
    void queryClient.invalidateQueries({ queryKey: ['contact-record', contact.id] });
  };

  const isFavourite = favouriteOverride ?? contact.isFavourite;
  const toggleFavourite = () => {
    const next = !isFavourite;
    setFavouriteOverride(next);
    void contactService
      .setFavourite(contact.id, next)
      .then(() => queryClient.invalidateQueries({ queryKey: ['contacts'] }))
      .catch(() => setFavouriteOverride(!next));
  };

  const deleteContact = () => {
    setConfirmingDelete(false);
    void contactService
      .deleteContact(contact.id)
      .then(() => {
        void queryClient.invalidateQueries({ queryKey: ['contacts'] });
        setEditing(false);
        router.replace('/(tabs)/contacts');
      })
      .catch(() => Alert.alert('Delete contact', 'Could not delete this contact.'));
  };

  const original = contactToForm(contact);

  const saveContact = async (form: ContactForm) => {
    try {
      await contactService.updateContact(contact.id, form, original);
    } catch (error) {
      // Part of it may have saved: show what the server holds now.
      refreshContact();
      throw error;
    }
    setPhoneOverride(null);
    if (form.mobile !== original.mobile || form.workPhone !== original.workPhone) setBannerDismissed(true);
    feedback.success();
    refreshContact();
  };

  const address = [original.street, original.city, original.postcode, original.country].filter(Boolean).join(', ');
  const details: { label: string; value: string; open?: () => void }[] = [
    { label: contact.category === 'client' ? 'Client Name' : 'Company', value: original.company },
    { label: 'Mobile', value: original.mobile },
    { label: 'Office', value: original.workPhone },
    { label: 'Email', value: original.email },
    {
      label: original.social ? socialName(original.social) : 'Social',
      value: original.social.replace(/^https:\/\/(www\.)?/, ''),
      open: () => void Linking.openURL(socialUrl(original.social)).catch(() => undefined),
    },
    { label: 'Job Title', value: original.jobTitle },
    { label: 'Address', value: address },
  ].filter((row) => row.value);

  const undoNumberChange = () => {
    if (!numberChange || undoing) return;
    setUndoing(true);
    setUndoFailed(false);
    void contactService
      .undoNumberChange(contact.id, numberChange.id)
      .then(() => {
        if (numberChange.previousNumber) setPhoneOverride(numberChange.previousNumber);
        setBannerDismissed(true);
        feedback.success();
        refreshContact();
      })
      .catch(() => {
        setUndoFailed(true);
        feedback.error();
      })
      .finally(() => setUndoing(false));
  };

  const openDocument = (document: ATSDocument) => {
    if (!document.downloadUrl) {
      Alert.alert(document.name, 'This document can only be opened in the CRM / ATS.');
      return;
    }
    setOpeningDocId(document.id);
    openPrivateFile(document.downloadUrl, document.filename ?? document.name)
      .catch((error: unknown) =>
        Alert.alert(document.name, error instanceof Error ? error.message : 'The file could not be opened.'),
      )
      .finally(() => setOpeningDocId(null));
  };

  const openInAts = () => {
    if (!contact.atsUrl) return;
    void Linking.openURL(contact.atsUrl).catch(() =>
      Alert.alert('Open In CRM / ATS', 'The CRM / ATS link could not be opened.'),
    );
  };

  const header = (
    <DetailHeader
      title="Record"
      rightElement={
        <IconButton
          icon={
            <Star
              size={19}
              color={colors.black}
              fill={isFavourite ? colors.black : "transparent"}
            />
          }
          onPress={toggleFavourite}
          accessibilityLabel={isFavourite ? 'Remove from favourites' : 'Add to favourites'}
          size={44}
          backgroundColor={colors.headerControl}
        />
      }
    >
      <View style={styles.identity}>
        <Avatar name={name} initials={initials(name)} size={layout.recordAvatar} />
        <View style={styles.identityTexts}>
          <AppText variant="screenTitle" color={colors.headerText} align="center" style={styles.name}>
            {name}
          </AppText>
          <AppText variant="supporting" color={colors.headerTextSecondary} align="center" numberOfLines={2}>
            {contactSubtitle(contact)}
          </AppText>
        </View>
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={`Edit ${name}`}
          onPress={() => setEditing(true)}
          scaleTo={0.95}
          hitSlop={6}
          style={styles.changeButton}
        >
          <Pencil size={14} color={colors.headerText} />
          <AppText style={styles.changeLabel} color={colors.headerText}>
            Edit
          </AppText>
        </PressableScale>
      </View>
      {showBanner && numberChange ? (
        <Animated.View entering={rise(0, 240)} style={styles.banner}>
          <View style={styles.bannerDot} />
          <AppText variant="supporting" style={styles.bannerText}>
            {undoFailed
              ? 'Not undone in the CRM / ATS. Try again.'
              : `${numberChangeText(numberChange.source, numberChange.changedAt)} · saved to CRM / ATS`}
          </AppText>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Undo number change"
            onPressIn={feedback.press}
            onPress={undoNumberChange}
            disabled={undoing}
            hitSlop={8}
          >
            <AppText style={styles.undo}>{undoing ? 'Undoing…' : 'Undo'}</AppText>
          </Pressable>
        </Animated.View>
      ) : null}
      <RecordActions
        onCall={() => startCall(contact.phone, contact)}
        onWhatsApp={() => openConversation(contact, 'whatsapp')}
        onSms={() => openConversation(contact, 'sms')}
        onEmail={() => void composeEmail(contact)}
      />
    </DetailHeader>
  );

  return (
    <ScreenContainer
      header={header}
      footer={<StandaloneTabBar activeName="contacts" />}
      scrollable
    >
      <Animated.View entering={rise()}>
        <SectionHeader title="Details" />
        <Card padded={false} style={styles.group}>
          {details.map((row, index) => (
            <View key={row.label} style={[styles.detail, index > 0 && styles.detailDivider]}>
              <AppText style={styles.detailLabel}>{row.label}</AppText>
              <AppText style={styles.detailValue} selectable={!row.open} numberOfLines={row.open ? 1 : undefined}>
                {row.value}
              </AppText>
              {row.open ? (
                <IconButton
                  icon={<ExternalLink size={17} color={colors.black} />}
                  onPress={row.open}
                  accessibilityLabel={`Open ${row.label}`}
                  size={28}
                  backgroundColor="transparent"
                />
              ) : null}
            </View>
          ))}
          {contact.atsSync ? (
            <View style={[styles.detail, styles.detailDivider]}>
              <View style={[styles.syncDot, { backgroundColor: contact.atsSync === 'failed' ? ACCENT.red : ACCENT.amber }]} />
              <AppText style={styles.detailValue}>
                {contact.atsSync === 'failed' ? contact.atsSyncError || 'Not sent to the CRM / ATS' : 'Saved · waiting for nightly sync'}
              </AppText>
            </View>
          ) : null}
        </Card>

        <SectionHeader title="Documents" />
        {documents && documents.length > 0 ? (
          <Card padded={false}>
            {documents.map((document, index) => (
              <View key={document.id}>
                {index > 0 ? <Divider /> : null}
                <DocumentRow
                  document={document}
                  opening={openingDocId === document.id}
                  onPress={() => openDocument(document)}
                />
              </View>
            ))}
          </Card>
        ) : (
          <Card>
            <AppText variant="supporting" color={colors.textSecondary}>
              No documents on this record yet.
            </AppText>
          </Card>
        )}

        {contact.atsUrl ? (
          <PressableScale
            accessibilityRole="link"
            accessibilityLabel="Open In CRM / ATS"
            onPress={openInAts}
            scaleTo={0.95}
            style={styles.atsButton}
          >
            <AppText style={styles.atsLabel}>Open In CRM / ATS</AppText>
          </PressableScale>
        ) : null}

      </Animated.View>

      <ContactEditor
        visible={editing}
        mode="edit"
        initial={original}
        initialKind={contact.category === 'client' ? 'client' : 'candidate'}
        onClose={() => setEditing(false)}
        onSave={saveContact}
        onDelete={mayDelete ? () => setConfirmingDelete(true) : undefined}
      >
        {/* Inside the editor: iOS drops a modal opened while another one is closing. */}
        <ConfirmationModal
          visible={confirmingDelete}
          title="Delete contact?"
          message={`${name} will be removed from your CallPilot contact cache. The next ATS sync can bring them back.`}
          confirmLabel="Delete"
          onConfirm={deleteContact}
          onCancel={() => setConfirmingDelete(false)}
        />
      </ContactEditor>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  identity: {
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.md,
  },
  identityTexts: {
    alignItems: 'center',
    gap: 2,
  },
  name: {
    fontSize: 23,
    lineHeight: 28,
  },
  changeButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 30,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.line,
  },
  changeLabel: {
    fontFamily: fontFamily.bold,
    fontSize: 13,
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginTop: spacing.lg,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.lightGrey,
  },
  bannerDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: ACCENT.mint,
  },
  bannerText: {
    flex: 1,
  },
  undo: {
    fontFamily: fontFamily.bold,
    fontSize: 14,
    textDecorationLine: 'underline',
  },
  atsButton: {
    alignSelf: 'center',
    marginTop: spacing.lg,
    height: 40,
    paddingHorizontal: spacing.xl,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  atsLabel: {
    fontFamily: fontFamily.bold,
    fontSize: 14,
  },
  group: {
    borderRadius: radius.lg,
    backgroundColor: colors.lightGrey,
    overflow: 'hidden',
  },
  detail: {
    minHeight: 42,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: 8,
  },
  detailDivider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.divider,
  },
  detailLabel: {
    width: 100,
    fontFamily: fontFamily.semibold,
    fontSize: 14,
    lineHeight: 20,
  },
  detailValue: {
    flex: 1,
    fontFamily: fontFamily.medium,
    fontSize: 14,
    lineHeight: 20,
  },
  syncDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
  },
});

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Pencil, Star } from 'lucide-react-native';
import React, { useState } from 'react';
import { Alert, Linking, Pressable, StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { ContactFormSheet, type ContactFormResult } from '../../components/contacts/ContactFormSheet';
import { DocumentRow } from '../../components/contacts/DocumentRow';
import { RecordActions } from '../../components/contacts/RecordActions';
import { StandaloneTabBar } from '../../components/layout/BottomTabBar';
import { DetailHeader } from '../../components/layout/DetailHeader';
import { ScreenContainer } from '../../components/layout/ScreenContainer';
import { AppButton } from '../../components/ui/AppButton';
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
import { useCommunications } from '../../hooks/useCommunications';
import { openPrivateFile } from '../../services/attachments';
import { contactService } from '../../services/contactService';
import { feedback } from '../../services/feedback';
import { ACCENT, colors, fontFamily, layout, radius, spacing } from '../../theme';
import { ATSDocument } from '../../types';
import {
  cleanName,
  companyName,
  contactSubtitle,
  initials,
  isNumberChangeOpen,
  numberChangeText,
} from '../../utils/contactDisplay';
import type { ContactForm } from '../../utils/contactEdit';
import { formatPhone } from '../../utils/formatPhone';

export default function ContactRecordScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { startCall, openConversation, composeEmail } = useCommunications();
  // Optimistic favourite state; null = follow the loaded record.
  const [favouriteOverride, setFavouriteOverride] = useState<boolean | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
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

  const contact = phoneOverride ? { ...loaded, phone: phoneOverride } : loaded;
  const name = cleanName(contact.name) || contact.name;
  const shownNumber = contact.phone ? formatPhone(contact.phone) : '';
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
        router.replace('/(tabs)/contacts');
      })
      .catch(() => Alert.alert('Delete contact', 'Could not delete this contact.'));
  };

  const original: ContactForm = {
    name: contact.name,
    company: companyName(contact.company),
    email: contact.email ?? '',
    phone: shownNumber,
  };

  const saveContact = async ({ form, keepOld }: ContactFormResult) => {
    try {
      await contactService.updateContact(contact.id, form, original, keepOld);
    } catch (error) {
      // Part of it may have saved: show what the server holds now.
      refreshContact();
      throw error;
    }
    setPhoneOverride(null);
    if (form.phone.trim() !== original.phone) setBannerDismissed(true);
    feedback.success();
    refreshContact();
  };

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
        <View style={styles.numberRow}>
          {shownNumber ? (
            <AppText style={styles.number} color={colors.headerText} selectable>
              {shownNumber}
            </AppText>
          ) : null}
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
        {contact.email ? (
          <AppText variant="supporting" color={colors.headerText} selectable numberOfLines={1}>
            {contact.email}
          </AppText>
        ) : null}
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

        <View style={styles.deleteWrap}>
          <AppButton
            label="Delete Contact"
            variant="danger"
            compact
            onPress={() => setConfirmingDelete(true)}
            fullWidth
          />
        </View>
      </Animated.View>

      <ContactFormSheet
        visible={editing}
        mode="edit"
        initial={original}
        showCompany={contact.category !== 'candidate' && contact.category !== 'staff'}
        onClose={() => setEditing(false)}
        onSave={saveContact}
      />

      <ConfirmationModal
        visible={confirmingDelete}
        title="Delete contact?"
        message={`${name} will be removed from your CallPilot contact cache. The next ATS sync can bring them back.`}
        confirmLabel="Delete"
        onConfirm={deleteContact}
        onCancel={() => setConfirmingDelete(false)}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  identity: {
    alignItems: 'center',
    gap: spacing.md,
    marginTop: spacing.lg,
  },
  identityTexts: {
    alignItems: 'center',
    gap: 2,
  },
  name: {
    fontSize: 23,
    lineHeight: 28,
  },
  numberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
  },
  number: {
    fontFamily: fontFamily.extrabold,
    fontSize: 18,
    lineHeight: 24,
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
  deleteWrap: {
    marginTop: spacing.xl,
    marginBottom: spacing.lg,
  },
});

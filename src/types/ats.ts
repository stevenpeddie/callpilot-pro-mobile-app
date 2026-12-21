export type ATSDocumentStatus = 'working' | 'waiting' | 'received';

/** Where a document came from; "upload" = added in the CRM / ATS or the app. */
export type ATSDocumentChannel = 'whatsapp' | 'sms' | 'email' | 'upload';

export interface ATSDocument {
  id: string;
  contactId: string;
  name: string;
  status: ATSDocumentStatus;
  /** ISO date; shown as "Expires 14 Mar 2031" (amber within 90 days, red when expired). */
  expiresOn?: string;
  /** ISO date; shown as "Received 26 Nov · WhatsApp" when there is no expiry. */
  receivedAt?: string;
  channel?: ATSDocumentChannel;
  /** Origin-relative private file URL (needs auth headers). */
  downloadUrl?: string;
  filename?: string;
}

export type ATSActivityType = 'call' | 'message' | 'voicemail' | 'note';

export interface ATSActivity {
  id: string;
  contactId: string;
  type: ATSActivityType;
  title: string;
  detail: string;
  timestamp: string;
  relatedCallId?: string;
  relatedConversationId?: string;
}

export const atsDocumentStatusLabel: Record<ATSDocumentStatus, string> = {
  working: 'Working',
  waiting: 'Waiting on candidate',
  received: 'Received',
};

export type MessageChannel = 'whatsapp' | 'sms' | 'email';

export type MessageType = 'text' | 'image' | 'file' | 'system';

export type MessageDeliveryStatus =
  | 'pending'
  | 'sent'
  | 'delivered'
  | 'read'
  | 'failed';

export interface Message {
  id: string;
  conversationId: string;

  sender: 'user' | 'contact' | 'system';

  channel: MessageChannel;
  type: MessageType;

  /** Bold heading inside a bubble (e.g. "Document request") */
  title?: string;
  content?: string;
  attachmentUri?: string;
  attachmentName?: string;
  attachmentKind?: 'photo' | 'document';
  /** Classified document type, e.g. "Right to Work". */
  documentType?: string;
  /** Classified as hours (server processing.hours_captured). */
  hoursCaptured?: boolean;
  /** Only true when the server confirmed the payroll-forwarding step. */
  hoursRouted?: boolean;
  /** Server delivery state verbatim (observed, queued, sent, delivered, read…). */
  serverStatus?: string;
  /** Provider failure text for a failed send. */
  failureReason?: string;

  timestamp: string;

  status?: MessageDeliveryStatus;
  isTemplate?: boolean;
  savedToATS?: boolean;
  /** Dot colour for system notices */
  systemTone?: 'success' | 'warning';
}

export interface Conversation {
  id: string;
  contactId: string;
  channel: MessageChannel;
  lastMessagePreview: string;
  lastMessageAt: string;
  unreadCount: number;
  /** Who sent the latest message ("You:" prefix when it was us). */
  lastSender?: 'user' | 'contact' | 'system';
  /** Latest message contains hours captured for Timesheets. */
  hoursCaptured?: boolean;
  /** Dialable number for this thread ("" for identity-only threads). */
  number?: string;
  /** Contact name/kind straight from the thread, when known. */
  contactName?: string;
  contactKind?: string;
  /** Server-backed thread (mobile API): one thread per number, all channels. */
  serverThread?: boolean;
  /** Channels used in this thread (server threads mix WhatsApp, SMS and Email). */
  channels?: MessageChannel[];
}

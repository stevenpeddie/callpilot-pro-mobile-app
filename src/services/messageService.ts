import { Contact, Conversation, Message, MessageChannel } from '../types';
import type { ConversationPage, ConversationsPage, MMessage } from './mobileApi';
import { mockConversations, mockMessages } from '../data/mockMessages';
import { ApiError, jigsaw } from './api';
import { mobileApi } from './mobileApi';
import { contactService } from './contactService';
import { SERVICE_MODE, mockDelay } from './config';
import {
  ApiMessage,
  isPhoneConversationKey,
  isUnknownEmailThread,
  mapConversationSummary,
  mapMessage,
  mapMobileMessage,
  mapMobileMessages,
  MESSAGE_STATUS_PUBLIC,
  parseConversationId,
} from './mappers';

export interface Inbox {
  /** All messages, oldest first. */
  messages: Message[];
  /** Contacts for every conversation, keyed by id. */
  contacts: Record<string, Contact>;
  /**
   * Server threads (M conversations/), newest first. When present they are
   * the conversation list; each thread's history loads with getThread().
   */
  threads?: Conversation[];
  /** Server total of unread inbound messages. */
  unreadCount?: number;
}

/** Older backend or no device session: use the legacy message feed. */
function mobileUnavailable(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 404 || error.status === 403);
}

/**
 * The next page's offset. The guide documents a number, but a DRF-style
 * server returns a URL ("...?offset=100"); read both so paging never stops
 * after the first page.
 */
function nextOffset(next: unknown, offset: number, received: number): number | null {
  if (typeof next === 'number') return next;
  if (typeof next !== 'string' || !next) return null;
  const match = /[?&]offset=(\d+)/.exec(next);
  if (match) return Number(match[1]);
  return received > 0 ? offset + received : null;
}

const LEGACY_PAGE = 100; // The API caps `limit` at 100.
const LEGACY_MAX = 500;

type LegacyPage = { results: ApiMessage[]; next?: string | null; count?: number };

const legacyPage = (offset: number) =>
  jigsaw<LegacyPage>(`messages/?limit=${LEGACY_PAGE}&offset=${offset}`);

/**
 * The newest LEGACY_MAX messages of the legacy feed. The feed may list
 * oldest first; reading only its first pages then shows a frozen inbox
 * while new messages (and their push notifications) keep arriving. When the
 * first page is oldest-first, read the tail of the feed instead.
 */
async function getLegacyMessages(): Promise<ApiMessage[]> {
  const first = await legacyPage(0);
  const firstResults = first.results ?? [];
  const count = typeof first.count === 'number' ? first.count : undefined;
  const oldestFirst =
    firstResults.length > 1 &&
    Date.parse(firstResults[0].created_at) <
      Date.parse(firstResults[firstResults.length - 1].created_at);

  if (oldestFirst && count !== undefined && count > firstResults.length) {
    const raw: ApiMessage[] = [];
    for (let offset = Math.max(0, count - LEGACY_MAX); offset < count; offset += LEGACY_PAGE) {
      const results = (await legacyPage(offset)).results ?? [];
      raw.push(...results);
      if (results.length < LEGACY_PAGE) break;
    }
    return raw;
  }

  // Newest first (or a single page): page forward from the start.
  const raw: ApiMessage[] = [...firstResults];
  let more = Boolean(first.next) && firstResults.length >= LEGACY_PAGE;
  for (let offset = LEGACY_PAGE; more && offset < LEGACY_MAX; offset += LEGACY_PAGE) {
    const page = await legacyPage(offset);
    const results = page.results ?? [];
    raw.push(...results);
    more = Boolean(page.next) && results.length >= LEGACY_PAGE;
  }
  return raw;
}

/** Up to 200 threads (offset paging, stop at next === null). */
async function getServerThreads(): Promise<Inbox> {
  const threads: Conversation[] = [];
  const messages: Message[] = [];
  let offset: number | null = 0;
  let unreadCount = 0;
  for (let page = 0; offset !== null && page < 2; page += 1) {
    const data: ConversationsPage = await mobileApi.conversations({ limit: 100, offset });
    unreadCount = data.unread_count ?? unreadCount;
    for (const t of data.results ?? []) {
      // Email only from known contacts.
      if (isUnknownEmailThread(t)) continue;
      threads.push(mapConversationSummary(t));
      if (t.last_message) messages.push(...mapMobileMessages(t.last_message, t.conversation_number));
    }
    offset = nextOffset(data.next, offset, data.results?.length ?? 0);
  }
  return { threads, messages, contacts: {}, unreadCount };
}

export interface SendMessageInput {
  conversationId: string;
  body: string;
  /** Approved template slug (e.g. "document_request"), like the web picker. */
  template?: string;
}

const liveMessageService = {
  async getInbox(): Promise<Inbox> {
    try {
      return await getServerThreads();
    } catch (error) {
      if (!mobileUnavailable(error)) throw error;
    }
    const raw = await getLegacyMessages();
    const messages = raw
      .map(mapMessage)
      .filter((m): m is Message => m !== null)
      .sort((a, b) => a.timestamp.localeCompare(b.timestamp));

    // Resolve the (few) conversation contacts so names render even when the
    // contact book page does not include them.
    const contactIds = [
      ...new Set(messages.map((m) => parseConversationId(m.conversationId).contactId)),
    ]
      // Number-only conversations have no ATS record to resolve.
      .filter((id) => !isPhoneConversationKey(id))
      .slice(0, 25);
    const resolved = await Promise.all(
      contactIds.map((id) => contactService.getContactById(id)),
    );
    const contacts: Record<string, Contact> = {};
    for (const contact of resolved) {
      if (contact) contacts[contact.id] = contact;
    }
    return { messages, contacts };
  },

  /** One thread's history, oldest first (server returns newest first). */
  async getThread(conversationNumber: string): Promise<Message[]> {
    const all: Message[] = [];
    let offset: number | null = 0;
    for (let page = 0; offset !== null && page < 5; page += 1) {
      const data: ConversationPage = await mobileApi.conversation(conversationNumber, { limit: 100, offset });
      all.push(...(data.results ?? []).flatMap((m) => mapMobileMessages(m, conversationNumber)));
      offset = nextOffset(data.next, offset, data.results?.length ?? 0);
    }
    return all.sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  },

  /** Server read cursor: everything up to this inbound message is read. */
  async markRead(conversationNumber: string, throughMessageUid: string): Promise<void> {
    await mobileApi.markConversationRead(conversationNumber, throughMessageUid);
  },

  /** Sends to a server thread: the contact when matched, else its number. */
  async sendToThread(thread: Conversation, body: string, template?: string): Promise<Message> {
    const target = thread.contactId && !thread.contactId.startsWith('+') && thread.contactId !== thread.id
      ? { contact: thread.contactId }
      : thread.number
        ? { to_number: thread.number }
        : null;
    if (!target) throw new Error('This conversation has no number to reply to.');
    const response = await jigsaw<MMessage>('messages/', 'POST', {
      ...target,
      body,
      channel: 'whatsapp',
      ...(template ? { template } : {}),
    });
    return mapMobileMessage(response, thread.id);
  },

  /**
   * Sends through the CallPilot pipeline (WhatsApp with SMS fallback is
   * decided server-side). Returns the delivery status the API reports.
   */
  async sendMessage({ conversationId, body, template }: SendMessageInput): Promise<Message['status']> {
    const { contactId } = parseConversationId(conversationId);
    const target = isPhoneConversationKey(contactId)
      ? { to_number: contactId }
      : { contact: contactId };
    const response = await jigsaw<{ status?: string; uid?: string }>('messages/', 'POST', {
      ...target,
      body,
      ...(template ? { template } : {}),
    });
    return MESSAGE_STATUS_PUBLIC[response.status ?? 'queued'] ?? 'sent';
  },

  /** AI reply suggestion for a conversation (web "Suggest reply"). */
  async suggestReply(contactId: string, conversationNumber?: string): Promise<string | undefined> {
    const response = await jigsaw<{ reply?: string }>('messages/suggest-reply/', 'POST', {
      contact_uid: contactId,
      ...(conversationNumber ? { conversation_number: conversationNumber } : {}),
    });
    return response.reply || undefined;
  },
};

const mockMessageService: typeof liveMessageService = {
  async getInbox() {
    await mockDelay();
    // Mock threads use friendly ids; re-key them the way the live API does
    // (contact__channel) so names and channels resolve like production.
    const key = new Map(mockConversations.map((c) => [c.id, `${c.contactId}__${c.channel}`]));
    return {
      messages: mockMessages.map((m) => ({ ...m, conversationId: key.get(m.conversationId) ?? m.conversationId })),
      contacts: {},
    };
  },
  async getThread() {
    return [];
  },
  async markRead() {},
  async sendToThread(thread, body) {
    await mockDelay(300);
    return {
      id: `msg-mock-${Date.now()}`, conversationId: thread.id, sender: 'user', channel: 'whatsapp',
      type: 'text', content: body, timestamp: new Date().toISOString(), status: 'delivered',
    };
  },
  async sendMessage() {
    await mockDelay(300);
    return 'delivered';
  },
  async suggestReply() {
    await mockDelay(400);
    return 'Thanks for sending these over — I will review them and get back to you shortly.';
  },
};

export const messageService =
  SERVICE_MODE === 'live' ? liveMessageService : mockMessageService;

export type { MessageChannel };

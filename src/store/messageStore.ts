import { create } from 'zustand';
import { Contact, Conversation, Message, MessageChannel } from '../types';
import { messageService } from '../services/messageService';
import { accountCache } from '../services/accountCache';
import { buildConversations, conversationId, messagePreview } from '../services/mappers';

type LoadStatus = 'idle' | 'loading' | 'ready' | 'error';

interface MessageState {
  status: LoadStatus;
  conversations: Conversation[];
  /** keyed by conversation id */
  messages: Record<string, Message[]>;
  /** Contacts for conversations, keyed by contact id (from the live feed). */
  conversationContacts: Record<string, Contact>;
  /** Conversation ids the user has opened in this session. */
  readConversationIds: Record<string, true>;

  load: () => Promise<void>;
  /** Loads a server thread's full history (mobile API threads only). */
  loadThread: (conversationId: string) => Promise<void>;
  markConversationRead: (conversationId: string) => void;
  sendMessage: (conversationId: string, content: string) => void;
  /** Sends the approved document-request template (web parity). */
  sendDocumentRequest: (conversationId: string) => void;
  addAttachment: (conversationId: string, name: string, uri?: string) => void;
  /** Returns the conversation id for the contact/channel, creating it if new. */
  ensureConversation: (contactId: string, channel: MessageChannel) => string;
}

function applyReadState(
  conversations: Conversation[],
  readIds: Record<string, true>,
): Conversation[] {
  return conversations.map((c) =>
    readIds[c.id] ? { ...c, unreadCount: 0 } : c,
  );
}

/** Conversations kept on the phone, shown at once on the next open. */
const CACHED_CONVERSATIONS = 100;

interface CachedInbox {
  conversations: Conversation[];
  messages: Record<string, Message[]>;
  conversationContacts: Record<string, Contact>;
}

function saveInbox(state: CachedInbox) {
  const conversations = [...state.conversations]
    .sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt))
    .slice(0, CACHED_CONVERSATIONS);
  const messages: Record<string, Message[]> = {};
  const conversationContacts: Record<string, Contact> = {};
  for (const c of conversations) {
    // Only the latest few messages per thread; opening a thread loads the rest.
    const list = (state.messages[c.id] ?? []).filter((m) => !m.id.startsWith('msg-local-'));
    if (list.length) messages[c.id] = list.slice(-3);
    const contact = state.conversationContacts[c.contactId];
    if (contact) conversationContacts[c.contactId] = contact;
  }
  void accountCache.write<CachedInbox>('messages', { conversations, messages, conversationContacts });
}

export const useMessageStore = create<MessageState>((set, get) => ({
  status: 'idle',
  conversations: [],
  messages: {},
  conversationContacts: {},
  readConversationIds: {},

  load: async () => {
    if (get().status === 'loading') return;
    const firstLoad = get().status === 'idle';
    set({ status: get().status === 'ready' ? 'ready' : 'loading' });
    if (firstLoad) {
      // The last inbox seen on this phone shows while the fresh one loads.
      const cached = await accountCache.read<CachedInbox>('messages');
      if (cached?.conversations?.length && get().status === 'loading') {
        set((s) => ({
          conversations: applyReadState(cached.conversations, s.readConversationIds),
          messages: { ...cached.messages, ...s.messages },
          conversationContacts: { ...cached.conversationContacts, ...s.conversationContacts },
          status: 'ready',
        }));
      }
    }
    try {
      const inbox = await messageService.getInbox();
      if (inbox.threads) {
        const threads = inbox.threads;
        set((s) => {
          // Keep loaded histories; add each thread's latest message if new.
          const messages = { ...s.messages };
          for (const m of inbox.messages) {
            const list = messages[m.conversationId] ?? [];
            if (!list.some((x) => x.id === m.id)) messages[m.conversationId] = [...list, m];
          }
          return { conversations: applyReadState(threads, s.readConversationIds), messages, status: 'ready' };
        });
        saveInbox(get());
        return;
      }
      const messages: Record<string, Message[]> = {};
      for (const m of inbox.messages) {
        (messages[m.conversationId] ??= []).push(m);
      }
      set((s) => ({
        conversations: applyReadState(
          buildConversations(inbox.messages),
          s.readConversationIds,
        ),
        messages,
        conversationContacts: { ...s.conversationContacts, ...inbox.contacts },
        status: 'ready',
      }));
      saveInbox(get());
    } catch {
      if (get().status !== 'ready') set({ status: 'error' });
    }
  },

  loadThread: async (id) => {
    const conversation = get().conversations.find((c) => c.id === id);
    if (!conversation?.serverThread) return;
    try {
      const history = await messageService.getThread(id);
      set((s) => {
        // Keep local sends the server has not echoed yet.
        const pending = (s.messages[id] ?? []).filter((m) => m.id.startsWith('msg-local-'));
        return { messages: { ...s.messages, [id]: [...history, ...pending] } };
      });
    } catch {
      // Keep what is shown; the next refresh retries.
    }
  },

  markConversationRead: (id) => {
    const conversation = get().conversations.find((c) => c.id === id);
    if (conversation?.serverThread) {
      // Server read cursor: through the newest inbound message.
      const newestInbound = [...(get().messages[id] ?? [])]
        .reverse()
        .find((m) => m.sender === 'contact');
      // Extra attachment bubbles carry "uid#n"; the cursor takes the message uid.
      if (newestInbound) void messageService.markRead(id, newestInbound.id.split('#')[0]).catch(() => undefined);
    }
    set((s) => ({
      readConversationIds: { ...s.readConversationIds, [id]: true },
      conversations: s.conversations.map((c) =>
        c.id === id ? { ...c, unreadCount: 0 } : c,
      ),
    }));
  },

  sendMessage: (id, content) => {
    const body = content.trim();
    if (!body) return;
    const conversation = get().conversations.find((c) => c.id === id);
    const channel: MessageChannel = conversation?.channel ?? 'whatsapp';
    const message: Message = {
      id: `msg-local-${Date.now()}`,
      conversationId: id,
      sender: 'user',
      channel,
      type: 'text',
      content: body,
      timestamp: new Date().toISOString(),
      status: 'pending',
    };
    set((s) => ({
      messages: { ...s.messages, [id]: [...(s.messages[id] ?? []), message] },
      conversations: upsertConversationPreview(s.conversations, id, body, message, channel),
    }));
    if (conversation?.serverThread) {
      void messageService
        .sendToThread(conversation, body)
        .then((saved) => replaceLocal(set, id, message.id, saved))
        .catch(() => markFailed(set, id, message.id));
      return;
    }
    void messageService
      .sendMessage({ conversationId: id, body })
      .then((status) => {
        set((s) => ({
          messages: {
            ...s.messages,
            [id]: (s.messages[id] ?? []).map((m) =>
              m.id === message.id ? { ...m, status } : m,
            ),
          },
        }));
      })
      .catch(() => {
        set((s) => ({
          messages: {
            ...s.messages,
            [id]: (s.messages[id] ?? []).map((m) =>
              m.id === message.id ? { ...m, status: 'failed' } : m,
            ),
          },
        }));
      });
  },

  sendDocumentRequest: (id) => {
    const conversation = get().conversations.find((c) => c.id === id);
    const channel: MessageChannel = conversation?.channel ?? 'whatsapp';
    const message: Message = {
      id: `msg-local-${Date.now()}`,
      conversationId: id,
      sender: 'user',
      channel,
      type: 'text',
      title: 'Document request',
      content: 'Document request template sent.',
      timestamp: new Date().toISOString(),
      status: 'pending',
      isTemplate: true,
    };
    set((s) => ({
      messages: { ...s.messages, [id]: [...(s.messages[id] ?? []), message] },
      conversations: upsertConversationPreview(
        s.conversations,
        id,
        'Document request',
        message,
        channel,
      ),
    }));
    if (conversation?.serverThread) {
      void messageService
        .sendToThread(conversation, '', 'document_request')
        .then((saved) => replaceLocal(set, id, message.id, { ...saved, title: 'Document request', content: saved.content || message.content }))
        .catch(() => markFailed(set, id, message.id));
      return;
    }
    void messageService
      .sendMessage({ conversationId: id, body: '', template: 'document_request' })
      .then((status) => {
        set((s) => ({
          messages: {
            ...s.messages,
            [id]: (s.messages[id] ?? []).map((m) =>
              m.id === message.id ? { ...m, status } : m,
            ),
          },
        }));
      })
      .catch(() => {
        set((s) => ({
          messages: {
            ...s.messages,
            [id]: (s.messages[id] ?? []).map((m) =>
              m.id === message.id ? { ...m, status: 'failed' } : m,
            ),
          },
        }));
      });
  },

  addAttachment: (id, name, uri) => {
    const conversation = get().conversations.find((c) => c.id === id);
    const message: Message = {
      id: `msg-local-${Date.now()}`,
      conversationId: id,
      sender: 'user',
      channel: conversation?.channel ?? 'whatsapp',
      type: 'image',
      attachmentName: name,
      attachmentUri: uri,
      attachmentKind: 'photo',
      timestamp: new Date().toISOString(),
      status: 'sent',
    };
    set((s) => ({
      messages: { ...s.messages, [id]: [...(s.messages[id] ?? []), message] },
      conversations: upsertConversationPreview(
        s.conversations,
        id,
        messagePreview(message),
        message,
        message.channel,
      ),
    }));
  },

  ensureConversation: (contactId, channel) => {
    const id = conversationId(contactId, channel);
    const existing = get().conversations.find((c) => c.id === id);
    if (existing) return id;
    const conversation: Conversation = {
      id,
      contactId,
      channel,
      lastMessagePreview: 'New conversation',
      lastMessageAt: new Date().toISOString(),
      unreadCount: 0,
    };
    set((s) => ({
      conversations: [conversation, ...s.conversations],
      messages: { ...s.messages, [id]: s.messages[id] ?? [] },
    }));
    return id;
  },
}));

type SetState = (fn: (s: MessageState) => Partial<MessageState>) => void;

/** Swap the optimistic bubble for the server's saved message. */
function replaceLocal(set: SetState, id: string, localId: string, saved: Message) {
  set((s) => ({
    messages: {
      ...s.messages,
      [id]: (s.messages[id] ?? []).map((m) => (m.id === localId ? { ...saved, conversationId: id } : m)),
    },
  }));
}

function markFailed(set: SetState, id: string, localId: string) {
  set((s) => ({
    messages: {
      ...s.messages,
      [id]: (s.messages[id] ?? []).map((m) => (m.id === localId ? { ...m, status: 'failed' } : m)),
    },
  }));
}

function upsertConversationPreview(
  conversations: Conversation[],
  id: string,
  preview: string,
  message: Message,
  channel: MessageChannel,
): Conversation[] {
  const exists = conversations.some((c) => c.id === id);
  if (!exists) {
    const contactId = id.split('__')[0];
    return [
      {
        id,
        contactId,
        channel,
        lastMessagePreview: preview,
        lastMessageAt: message.timestamp,
        unreadCount: 0,
        lastSender: message.sender,
        hoursCaptured: Boolean(message.hoursCaptured),
      },
      ...conversations,
    ];
  }
  return conversations.map((c) =>
    c.id === id
      ? {
          ...c,
          lastMessagePreview: preview,
          lastMessageAt: message.timestamp,
          lastSender: message.sender,
          hoursCaptured: Boolean(message.hoursCaptured),
        }
      : c,
  );
}

import { ATSActivity, ATSDocument, Contact } from '../types';
import { mockContacts } from '../data/mockContacts';
import { mockActivity, mockDocuments } from '../data/mockATS';
import { contactChanges, contactToForm, emptyContactForm, toApiChanges, unsavedFields, unsavedText, type ContactForm } from '../utils/contactEdit';
import { ApiError, apiRequest, jigsaw } from './api';
import { SERVICE_MODE, mockDelay } from './config';
import { mobileApi, type ContactsPage } from './mobileApi';
import {
  ApiContact,
  ApiOrgContact,
  mapActivity,
  mapOrgContact,
  mapContact,
  mapDocument,
} from './mappers';

export interface ContactRecord {
  contact: Contact;
  documents: ATSDocument[];
  activity: ATSActivity[];
}

export interface ContactPage {
  list: Contact[];
  next: number | null;
  count: number;
}

/** ATS contact sync job, as returned by GET/POST /jigsaw/contacts/sync/. */
export interface ContactSyncJob {
  status: string;
  stage?: string;
  processed: number;
  created: number;
  updated: number;
  skipped: number;
  error?: string;
  finished_at?: string | null;
  /** In the future: paused at the provider's daily limit until then. */
  resume_after?: string | null;
}

const CONTACTS_PAGE_SIZE = 50;

function isNotFound(error: unknown): boolean {
  return error instanceof ApiError && error.status === 404;
}

/** Mobile directory metadata: real last completed sync and CRM record totals. */
export interface DirectoryInfo {
  count: number;
  lastSyncedAt: string | null;
  crmRecordCounts: { candidates: number; clients: number; companies: number } | null;
}

/** 403/404: no device-bound mobile session or an older backend. */
function mobileUnavailable(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 404 || error.status === 403);
}

/** Text for the form when the server turns a save down. */
function saveError(error: unknown, unsupported: string): Error {
  if (error instanceof ApiError) {
    if (error.status === 404 || error.status === 405) return new Error(unsupported);
    if (error.status === 403) return new Error('You do not have access to change this contact.');
    if ([400, 409, 422].includes(error.status) && error.message) return new Error(error.message);
  }
  return new Error('Not saved. Try again.');
}

function notSaved(changes: Partial<ContactForm>, data: ApiContact) {
  return unsavedFields(changes, { ...contactToForm(mapContact(data)), note: data.note });
}

/** Fetch exactly one batch. Continuation is requested by the list's scroll handler. */
async function getContactPage(query = '', offset = 0, kind = 'all'): Promise<ContactPage> {
  try {
    const data: ContactsPage = await mobileApi.contacts({ q: query || undefined, kind: kind as import('./mobileApi').ContactKindFilter, limit: CONTACTS_PAGE_SIZE, offset });
    return { list: (data.results ?? []).map((c) => mapContact(c as ApiContact)), next: data.next, count: data.count };
  } catch (error) {
    if (!mobileUnavailable(error)) throw error;
  }
  const params = new URLSearchParams({ limit: String(CONTACTS_PAGE_SIZE), offset: String(offset), q: query });
  if (kind !== 'all') params.set('kind', kind);
  try {
    const data = await jigsaw<{ results: ApiContact[]; next: number | null; count: number }>(`contacts/?${params}`);
    return { list: (data.results ?? []).map(mapContact), next: data.next, count: data.count };
  } catch (error) {
    if (!isNotFound(error)) throw error;
  }
  const orgParams = new URLSearchParams({ page: String(offset / CONTACTS_PAGE_SIZE + 1), page_size: String(CONTACTS_PAGE_SIZE), search: query });
  if (kind === 'candidate') orgParams.set('origin', 'candidate');
  if (kind === 'client') orgParams.set('origin', 'contact');
  const data = await apiRequest<{ results: ApiOrgContact[]; next: string | null; count: number }>(`/contacts/?${orgParams}`);
  return { list: (data.results ?? []).map(mapOrgContact), next: data.next ? offset + CONTACTS_PAGE_SIZE : null, count: data.count };
}

const liveContactService = {
  getContactPage,
  /** A bounded first batch for contact previews and caller enrichment. */
  async getContacts(query?: string): Promise<Contact[]> {
    return (await getContactPage(query?.trim())).list;
  },

  /** Count, real last completed sync time and CRM totals (null when not synced). */
  async getDirectoryInfo(): Promise<DirectoryInfo | undefined> {
    try {
      const data = await mobileApi.contacts({ limit: 1 });
      return { count: data.count, lastSyncedAt: data.last_synced_at, crmRecordCounts: data.crm_record_counts };
    } catch {
      return undefined;
    }
  },

  async getContactById(id: string): Promise<Contact | undefined> {
    try {
      const data = await jigsaw<ApiContact>(`contacts/${encodeURIComponent(id)}/`);
      return mapContact(data);
    } catch (error) {
      if (!isNotFound(error)) return undefined;
      return apiRequest<ApiOrgContact>(`/contacts/${encodeURIComponent(id)}/`)
        .then(mapOrgContact)
        .catch(() => undefined);
    }
  },

  /** Full record: contact + ATS documents + ATS activity in one request. */
  async getContactRecord(id: string): Promise<ContactRecord | undefined> {
    try {
      const data = await jigsaw<ApiContact>(`contacts/${encodeURIComponent(id)}/`);
      return {
        contact: mapContact(data),
        documents: (data.documents ?? []).map(mapDocument),
        activity: (data.activity ?? [])
          .map((a) => mapActivity(a, id))
          .sort((a, b) => b.timestamp.localeCompare(a.timestamp)),
      };
    } catch {
      return undefined;
    }
  },

  /** Toggle the ATS favourite star (web parity). */
  async setFavourite(id: string, favourite: boolean): Promise<void> {
    await jigsaw(`contacts/${encodeURIComponent(id)}/`, 'PATCH', { favourite });
  },

  /** Remove the contact from the CallPilot cache (web parity). */
  async deleteContact(id: string): Promise<void> {
    await jigsaw(`contacts/${encodeURIComponent(id)}/`, 'DELETE');
  },

  /**
   * Record > Edit. One PATCH J contacts/CONTACT_UUID/ with only the changed
   * fields. CallPilot keeps the change and `ats_sync: "daily"` asks the server
   * to send it to the CRM / ATS in the daily update. A field the server's reply
   * does not show is never reported as saved.
   */
  async updateContact(id: string, form: ContactForm, original: ContactForm): Promise<void> {
    const changes = contactChanges(form, original);
    if (Object.keys(changes).length === 0) return;
    let missing;
    try {
      const saved = await jigsaw<ApiContact>(`contacts/${encodeURIComponent(id)}/`, 'PATCH', toApiChanges(changes));
      missing = notSaved(changes, saved);
    } catch (error) {
      throw saveError(error, 'This contact is no longer on the server.');
    }
    if (missing.length) throw new Error(unsavedText(missing));
  },

  /** Calls > New Contact. POST J contacts/. Resolves only with a real saved record. */
  async createContact(form: ContactForm, kind: 'candidate' | 'client'): Promise<string> {
    try {
      const body = { ...toApiChanges(contactChanges(form, emptyContactForm())), kind };
      const saved = await jigsaw<ApiContact | null>('contacts/', 'POST', body);
      if (saved?.uid) return saved.uid;
    } catch (error) {
      throw saveError(error, 'Not saved. Adding contacts is not switched on for this account yet.');
    }
    throw new Error('Not saved. Try again.');
  },

  /** Undo an automatic number change (within 7 days). Not yet in the backend guide. */
  async undoNumberChange(id: string, changeId?: string): Promise<void> {
    await jigsaw(`mobile/contacts/${encodeURIComponent(id)}/number/undo/`, 'POST', changeId ? { change_uid: changeId } : {});
  },

  /** Kick off a full ATS contact sync; returns the job snapshot. */
  async syncContacts(): Promise<ContactSyncJob | undefined> {
    const data = await jigsaw<{ job?: ContactSyncJob }>('contacts/sync/', 'POST', {});
    return data.job;
  },

  /** Last/current sync job, for the status banner. */
  async getSyncStatus(): Promise<ContactSyncJob | undefined> {
    try {
      const data = await jigsaw<{ job?: ContactSyncJob }>('contacts/sync/');
      return data.job;
    } catch {
      return undefined;
    }
  },
};

function mockFields({ note: _note, social, street, city, postcode, country, ...form }: ContactForm) {
  return {
    ...form,
    socialUrl: social,
    name: `${form.firstName} ${form.lastName}`.trim(),
    phone: form.mobile || form.workPhone,
    address: { street, city, postcode, country },
  };
}

const mockContactService: typeof liveContactService = {
  async getContactPage(query = '', offset = 0, kind = 'all') {
    await mockDelay();
    const rows = mockContacts.filter((c) => (kind === 'all' || c.category === kind) && (!query || `${c.name} ${c.phone} ${c.email ?? ''}`.toLowerCase().includes(query.toLowerCase())));
    return { list: rows.slice(offset, offset + CONTACTS_PAGE_SIZE), next: offset + CONTACTS_PAGE_SIZE < rows.length ? offset + CONTACTS_PAGE_SIZE : null, count: rows.length };
  },
  async getContacts(query?: string) {
    await mockDelay();
    const q = query?.trim().toLowerCase();
    if (!q) return mockContacts;
    return mockContacts.filter(
      (c) => c.name.toLowerCase().includes(q) || c.phone.includes(q),
    );
  },
  async getContactById(id: string) {
    await mockDelay(150);
    return mockContacts.find((c) => c.id === id);
  },
  async getContactRecord(id: string) {
    await mockDelay(200);
    const contact = mockContacts.find((c) => c.id === id);
    if (!contact) return undefined;
    return {
      contact,
      documents: mockDocuments.filter((d) => d.contactId === id),
      activity: mockActivity
        .filter((a) => a.contactId === id)
        .sort((a, b) => b.timestamp.localeCompare(a.timestamp)),
    };
  },
  async setFavourite() {
    await mockDelay(150);
  },
  async deleteContact() {
    await mockDelay(200);
  },
  async updateContact(id: string, form: ContactForm) {
    await mockDelay(300);
    const index = mockContacts.findIndex((c) => c.id === id);
    if (index < 0) throw new Error('Not saved. Try again.');
    mockContacts[index] = { ...mockContacts[index], ...mockFields(form), atsSync: 'pending' };
  },
  async createContact(form: ContactForm, kind: 'candidate' | 'client') {
    await mockDelay(300);
    const id = `new-${mockContacts.length + 1}`;
    mockContacts.push({ id, ...mockFields(form), category: kind, isFavourite: false, atsSync: 'pending' });
    return id;
  },
  async undoNumberChange() {
    await mockDelay(200);
  },
  async syncContacts() {
    await mockDelay(400);
    return { status: 'completed', processed: 4, created: 0, updated: 4, skipped: 0 };
  },
  async getDirectoryInfo() {
    return { count: mockContacts.length, lastSyncedAt: new Date().toISOString(), crmRecordCounts: null };
  },
  async getSyncStatus() {
    await mockDelay(150);
    return { status: 'completed', processed: 4, created: 0, updated: 4, skipped: 0 };
  },
};

export const contactService =
  SERVICE_MODE === 'live' ? liveContactService : mockContactService;

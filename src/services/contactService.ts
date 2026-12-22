import { ATSActivity, ATSDocument, Contact } from '../types';
import { mockContacts } from '../data/mockContacts';
import { mockActivity, mockDocuments } from '../data/mockATS';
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

interface ContactListResponse {
  results: ApiContact[];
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
}

/** Smaller pages answer faster, so the first contacts show sooner. */
const CONTACTS_PAGE_SIZE = 200;
/** Safety cap: 500 pages × 200 = 100k contacts. */
const MAX_PAGES = 500;

/** Called with everything loaded so far, after each page. */
export type ContactsProgress = (soFar: Contact[]) => void;

/**
 * A later page failing keeps the contacts already loaded (the next refresh
 * tries again); only a failed first page is an error.
 */
async function pageThrough(
  fetchPage: (offset: number) => Promise<{ list: Contact[]; next: number | null }>,
  onProgress?: ContactsProgress,
): Promise<Contact[]> {
  const all: Contact[] = [];
  let offset: number | null = 0;
  for (let page = 0; offset !== null && page < MAX_PAGES; page += 1) {
    let result: { list: Contact[]; next: number | null };
    try {
      result = await fetchPage(offset);
    } catch (error) {
      if (page === 0) throw error;
      break;
    }
    all.push(...result.list);
    offset = result.next;
    if (offset !== null) onProgress?.(dedupe(all));
  }
  return dedupe(all);
}

/** Production has no /jigsaw/* routes (dev-only); they answer 404 there. */
function isNotFound(error: unknown): boolean {
  return error instanceof ApiError && error.status === 404;
}

/**
 * Production contacts. Pages through every result (not just page 1) so all
 * companies and client contacts load and the counts match the CRM / ATS.
 */
async function getOrgContacts(q?: string): Promise<Contact[]> {
  const all: ApiOrgContact[] = [];
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const params = new URLSearchParams({ page: String(page), page_size: '200' });
    if (q && q.length >= 2) params.set('search', q);
    let data: unknown;
    try {
      data = await apiRequest<unknown>(`/contacts/?${params.toString()}`);
    } catch (error) {
      // Past the last page some APIs answer 404 instead of an empty list.
      if (page > 1 && isNotFound(error)) break;
      throw error;
    }
    const body = data as { results?: unknown[]; contacts?: unknown[]; next?: string | null; count?: number } | null;
    const list = (Array.isArray(data) ? data : (body?.results ?? body?.contacts ?? [])) as ApiOrgContact[];
    all.push(...list);
    const total = body?.count;
    if (Array.isArray(data) || list.length === 0 || body?.next === null) break;
    if (typeof total === 'number' && all.length >= total) break;
    if (!body?.next && list.length < 200) break;
  }
  return dedupe(all.map(mapOrgContact));
}

function dedupe(contacts: Contact[]): Contact[] {
  const seen = new Map<string, Contact>();
  for (const c of contacts) if (!seen.has(c.id)) seen.set(c.id, c);
  return [...seen.values()];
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

/**
 * Canonical mobile directory (M contacts/): deduplicated people with
 * display_name, display_kind, staff label and opt-out warning. `next` is a
 * numeric offset; stop only at null (guide section 9).
 */
async function getAllMobileContacts(q?: string, onProgress?: ContactsProgress): Promise<Contact[]> {
  const query = q && q.length >= 2 ? q : undefined;
  return pageThrough(async (offset) => {
    const data: ContactsPage = await mobileApi.contacts({ q: query, limit: CONTACTS_PAGE_SIZE, offset });
    return {
      list: (data.results ?? []).map((c) => mapContact(c as ApiContact)),
      next: typeof data.next === 'number' ? data.next : null,
    };
  }, onProgress);
}

/** Every ATS contact, page by page (offset paging), until no more come back. */
async function getAllJigsawContacts(q?: string, onProgress?: ContactsProgress): Promise<Contact[]> {
  let loaded = 0;
  return pageThrough(async (offset) => {
    const params = new URLSearchParams({ limit: String(CONTACTS_PAGE_SIZE), offset: String(offset) });
    if (q && q.length >= 2) {
      params.set('q', q);
      params.set('search', q);
    }
    const data = await jigsaw<ContactListResponse>(`contacts/?${params.toString()}`);
    const list = data.results ?? [];
    loaded += list.length;
    const done = list.length < CONTACTS_PAGE_SIZE || (typeof data.count === 'number' && loaded >= data.count);
    return { list: list.map(mapContact), next: done ? null : offset + CONTACTS_PAGE_SIZE };
  }, onProgress);
}

const liveContactService = {
  /** Lists ATS contacts; `query` searches server-side (name/number/email). */
  async getContacts(query?: string, onProgress?: ContactsProgress): Promise<Contact[]> {
    const q = query?.trim();
    try {
      return await getAllMobileContacts(q, onProgress);
    } catch (error) {
      if (!mobileUnavailable(error)) throw error;
    }
    try {
      return await getAllJigsawContacts(q, onProgress);
    } catch (error) {
      if (!isNotFound(error)) throw error;
      return getOrgContacts(q);
    }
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
   * Record > Change Number. PATCH J contacts/CONTACT_UUID/ (guide section 12)
   * with the new `phone`; `keep_old` asks the server to keep the old number
   * as the other phone on the CRM / ATS record. Returns the saved contact.
   */
  async changeNumber(id: string, mobile: string, keepOld: boolean): Promise<Contact> {
    const data = await jigsaw<ApiContact>(`contacts/${encodeURIComponent(id)}/`, 'PATCH', {
      phone: mobile,
      keep_old: keepOld,
    });
    return mapContact(data);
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

const mockContactService: typeof liveContactService = {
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
  async changeNumber(id: string, mobile: string) {
    await mockDelay(300);
    const contact = mockContacts.find((c) => c.id === id);
    if (!contact) throw new ApiError(404, null, 'Contact not found');
    return { ...contact, phone: mobile };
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

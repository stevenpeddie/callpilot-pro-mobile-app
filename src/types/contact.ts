import type { ATSDocument } from './ats';

/** 'staff' = our own team (Fix list §1.5 / §5.3); never logged as a candidate. */
export type ContactCategory = 'candidate' | 'client' | 'supplier' | 'staff';

/**
 * A number the server changed automatically (e.g. "my new number is …" on
 * WhatsApp). Shown on Record as a banner with Undo.
 */
export interface ContactNumberChange {
  id?: string;
  /** whatsapp, sms or email. */
  source: string;
  changedAt: string;
  previousNumber?: string;
  /** Undo is offered until this time (7 days after the change). */
  undoUntil?: string;
}

export interface Contact {
  id: string;
  name: string;
  phone: string;
  email?: string;

  category: ContactCategory;
  company?: string;
  jobTitle?: string;
  firstName?: string;
  lastName?: string;
  mobile?: string;
  workPhone?: string;
  /** Main social media page. */
  socialUrl?: string;
  address?: { street?: string; city?: string; postcode?: string; country?: string };
  /** The contact's saved note. */
  note?: string;
  /** 'pending' = saved in CallPilot, goes to the CRM / ATS in the daily update. */
  atsSync?: 'pending' | 'failed';
  /** Why the CRM / ATS update failed; the edit itself is still saved. */
  atsSyncError?: string;
  location?: string;

  isFavourite: boolean;

  atsId?: string;
  atsStatus?: string;
  atsStatusDetail?: string;
  openJobs?: number;
  lastContact?: string;
  documents?: ATSDocument[];
  /** "Do Not Contact / Opted Out" from the mobile directory, or undefined. */
  warning?: string;
  /** Link to the record in the ATS (JobAdder), when known. */
  atsUrl?: string;
  /** Latest automatic number change, when the server reports one. */
  numberChange?: ContactNumberChange;
}

export const contactCategoryLabel: Record<ContactCategory, string> = {
  candidate: 'Candidate',
  client: 'Client',
  supplier: 'Supplier',
  staff: 'Staff',
};

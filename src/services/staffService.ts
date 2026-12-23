import { contactChanges, contactFormError, emptyContactForm, tidyField, toApiChanges, unsavedFields, unsavedText, type ContactForm } from '../utils/contactEdit';
import { ApiError, apiRequest } from './api';
import { callService, type Colleague } from './callService';
import { SERVICE_MODE, mockDelay } from './config';

export function staffToForm(person: Colleague): ContactForm {
  const [first = '', ...rest] = person.name.trim().split(/\s+/);
  return {
    ...emptyContactForm(),
    firstName: person.first_name ?? first,
    lastName: person.last_name ?? rest.join(' '),
    jobTitle: person.job_title ?? '',
    mobile: tidyField('mobile', person.mobile ?? ''),
    workPhone: tidyField('workPhone', person.number ?? ''),
    email: person.email ?? '',
  };
}

/** Staff may have only an extension, so a missing phone number is allowed. */
export function staffFormError(form: ContactForm, original?: ContactForm) {
  const problem = contactFormError(form, original);
  return problem?.field === 'mobile' && !form.mobile.trim() ? contactFormError({ ...form, mobile: '07700 900000' }, original) : problem;
}

/** Everyone on the phone system. Saves send only the fields that changed. */
const liveService = {
  list: () => callService.getColleagues(),
  async update(person: Colleague, form: ContactForm): Promise<void> {
    const changes = contactChanges(form, staffToForm(person));
    if (Object.keys(changes).length === 0) return;
    let saved: Colleague | null;
    try {
      const { office_phone, ...body } = toApiChanges(changes);
      saved = await apiRequest<Colleague | null>(`/voice/api/colleagues/${encodeURIComponent(person.uid)}/`, {
        method: 'PATCH',
        body: office_phone === undefined ? body : { ...body, number: office_phone },
      });
    } catch (error) {
      if (error instanceof ApiError && error.status === 403) throw new Error('Not saved. Only an admin can edit staff.');
      if (error instanceof ApiError && [404, 405].includes(error.status)) throw new Error('Not saved. Editing staff is not switched on yet.');
      if (error instanceof ApiError && error.status === 400 && error.message) throw new Error(error.message);
      throw new Error('Not saved. Try again.');
    }
    const missing = unsavedFields(changes, saved?.name ? staffToForm(saved) : {});
    if (missing.length) throw new Error(unsavedText(missing));
  },
};

let mockStaff: Colleague[] | null = null;
const mockService: typeof liveService = {
  async list() {
    mockStaff ??= await callService.getColleagues();
    return mockStaff;
  },
  async update(person, form) {
    await mockDelay(200);
    mockStaff = (mockStaff ?? []).map((row) =>
      row.uid === person.uid
        ? {
            ...row,
            name: `${form.firstName} ${form.lastName}`.trim(),
            first_name: form.firstName,
            last_name: form.lastName,
            job_title: form.jobTitle,
            mobile: form.mobile,
            number: form.workPhone,
            email: form.email,
            ats_sync_status: 'pending',
          }
        : row,
    );
  },
};

export const staffService = SERVICE_MODE === 'live' ? liveService : mockService;

import { apiRequest } from './api';
import { SERVICE_MODE, mockDelay } from './config';

export interface BusinessNumber {
  uid: string;
  /** E.164. */
  number: string;
  label: string;
  isMain: boolean;
}

interface ApiNumbers {
  /** Sent by the server to the owner only. */
  can_delete?: boolean;
  results?: { uid: string; number: string; label?: string; is_main?: boolean }[];
}

const PATH = '/voice/api/recording-settings/';

const liveService = {
  /** The business's numbers, for the owner. Null for everyone else, so nothing is shown. */
  async list(): Promise<BusinessNumber[] | null> {
    const data = await apiRequest<ApiNumbers>(PATH);
    if (data?.can_delete !== true) return null;
    return (data.results ?? []).map((row) => ({
      uid: row.uid,
      number: row.number,
      label: row.label ?? '',
      isMain: row.is_main === true,
    }));
  },
  async remove(number: BusinessNumber): Promise<void> {
    await apiRequest(PATH, { method: 'DELETE', body: { uid: number.uid, confirm: number.number } });
  },
};

let mockNumbers: BusinessNumber[] = [
  { uid: '1', number: '+441632960100', label: 'Main line', isMain: true },
  { uid: '2', number: '+441632960101', label: '', isMain: false },
];
const mockService: typeof liveService = {
  async list() {
    await mockDelay();
    return mockNumbers;
  },
  async remove(number) {
    await mockDelay(300);
    mockNumbers = mockNumbers.filter((row) => row.uid !== number.uid);
  },
};

export const businessNumbersService = SERVICE_MODE === 'live' ? liveService : mockService;

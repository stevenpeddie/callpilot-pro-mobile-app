import { ApiError, apiRequest } from './api';
import { SERVICE_MODE, mockDelay } from './config';

/**
 * Messages > Other: social media, Google and the rest. The CallPilot server
 * says which connections this business can have and their state
 * (GET M connections/). Until the server has that address, the standard list shows.
 */
export type ConnectionKey =
  | 'facebook' | 'instagram' | 'linkedin' | 'x' | 'youtube' | 'tiktok' | 'telegram'
  | 'gmail' | 'google_calendar' | 'google_reviews' | 'live_chat' | 'slack' | 'teams';

/** available = Connect; requested = waiting for CallPilot to switch it on. */
export type ConnectionState = 'available' | 'connected' | 'requested';

export interface Connection {
  key: ConnectionKey;
  state: ConnectionState;
}

export const CONNECTION_KEYS: ConnectionKey[] = [
  'facebook', 'instagram', 'linkedin', 'x', 'youtube', 'tiktok', 'telegram',
  'gmail', 'google_calendar', 'google_reviews', 'live_chat', 'slack', 'teams',
];
const STATES: ConnectionState[] = ['available', 'connected', 'requested'];
const PATH = '/jigsaw/mobile/connections/';
/** TikTok's messaging API is not open to UK businesses, so only the server can add it. */
const STANDARD: Connection[] = CONNECTION_KEYS.filter((key) => key !== 'tiktok').map((key) => ({ key, state: 'available' }));

/** The server cannot connect this one yet. */
export class ConnectionNotReadyError extends Error {
  constructor() {
    super('Not available to connect yet.');
  }
}

export function toConnections(data: unknown): Connection[] {
  const results = (data as { results?: unknown } | null)?.results;
  if (!Array.isArray(results)) return [];
  const states = new Map(results.map((row: { key?: unknown; status?: unknown }) => [row?.key, row?.status]));
  return CONNECTION_KEYS.filter((key) => STATES.includes(states.get(key) as ConnectionState)).map((key) => ({
    key,
    state: states.get(key) as ConnectionState,
  }));
}

const liveService = {
  async list(): Promise<Connection[]> {
    try {
      return toConnections(await apiRequest<unknown>(PATH));
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) return STANDARD;
      if (error instanceof ApiError && error.status === 403) return [];
      throw error;
    }
  },
  /** The provider's own sign-in page to open, or null when CallPilot saved a request instead. */
  async connect(key: ConnectionKey): Promise<string | null> {
    let data: { status?: string; connect_url?: string } | null;
    try {
      data = await apiRequest<{ status?: string; connect_url?: string }>(`${PATH}${key}/connect/`, { method: 'POST', body: {} });
    } catch (error) {
      // Already connected elsewhere: the refreshed list shows it.
      if (error instanceof ApiError && error.status === 409) return null;
      if (error instanceof ApiError && error.status === 404) throw new ConnectionNotReadyError();
      if (error instanceof ApiError && error.status === 403 && error.message) throw new Error(error.message);
      throw new Error('Could not connect. Try again.');
    }
    if (typeof data?.connect_url === 'string' && data.connect_url.startsWith('https://')) return data.connect_url;
    if (data?.status === 'requested' || data?.status === 'connected') return null;
    throw new Error('Could not connect. Try again.');
  },
};

let mockState: Connection[] = CONNECTION_KEYS.filter((key) => key !== 'tiktok').map((key) => ({
  key,
  state: key === 'teams' ? 'connected' : 'available',
}));
const mockService: typeof liveService = {
  async list() {
    await mockDelay(100);
    return mockState;
  },
  async connect(key) {
    await mockDelay(200);
    const state = key === 'facebook' || key === 'gmail' ? 'connected' : 'requested';
    mockState = mockState.map((row) => (row.key === key ? { key, state } : row));
    return null;
  },
};

export const connectionService = SERVICE_MODE === 'live' ? liveService : mockService;

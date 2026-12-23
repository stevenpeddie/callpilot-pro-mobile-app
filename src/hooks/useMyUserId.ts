import { useQuery } from '@tanstack/react-query';
import { SERVICE_MODE } from '../services/config';
import { mobileApi } from '../services/mobileApi';

/** The signed-in user's server ID, so the staff list never offers a call to yourself. */
export function useMyUserId(): number | null {
  const { data } = useQuery({
    queryKey: ['my-user-id'],
    queryFn: async () => (SERVICE_MODE === 'live' ? (await mobileApi.preferences()).user?.id ?? null : null),
    staleTime: Infinity,
  });
  return data ?? null;
}

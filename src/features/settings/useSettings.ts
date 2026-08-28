import { useQuery } from '@tanstack/react-query';
import { db } from '@/db/database';
import type { BusinessSettings } from '@/domain/types';

export function useSettings() {
  return useQuery({
    queryKey: ['settings'],
    queryFn: async () => (await db.settings.get('settings')) as BusinessSettings,
  });
}

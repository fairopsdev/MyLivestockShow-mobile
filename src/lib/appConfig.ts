import { useQuery } from '@tanstack/react-query';

import { call } from './api';

// What the platform's Mobile app settings say this app shows (Platform admin →
// Mobile app on the website), read each time the app opens.

export type HomeSection = 'next_show' | 'attention' | 'sale' | 'animals' | 'premiums';
export type Layout = { sections: HomeSection[]; maintenance_message: string; announcement: { title: string; text: string } | null };

const DEFAULT: Layout = { sections: ['next_show', 'attention', 'sale', 'animals', 'premiums'], maintenance_message: '', announcement: null };

export function useLayout(): Layout {
  const q = useQuery({
    queryKey: ['app-config'],
    staleTime: 10 * 60_000,
    queryFn: () => call<{ layout: Layout | null }>('mobileApp', { action: 'config', app: 'mls' }),
  });
  const l = q.data?.layout;
  return l ? { ...DEFAULT, ...l, sections: l.sections?.length ? l.sections : DEFAULT.sections } : DEFAULT;
}

import { createContext, useContext, useMemo, type ReactNode } from 'react';

import { addDays, localToday } from './archive';
import { useAccount } from './data';
import type { Fair } from './types';

// Which fairs Home, the Ring and Results show: always every fair the account
// is linked to, together (nothing to pick first). With one fair, that fair.

type FairValue = {
  fairs: Fair[];          // every fair the account is linked to
  fair: Fair | null;      // the only fair, or null with several
  scope: Fair[];          // the fairs being shown (all of them)
  allMode: boolean;       // more than one fair
  showDays: Set<string>;  // fairs with one of the account's shows running (a day either side): the ones whose rings can be live
};
const FairContext = createContext<FairValue>({ fairs: [], fair: null, scope: [], allMode: false, showDays: new Set() });

export function FairProvider({ children, enabled = true }: { children: ReactNode; enabled?: boolean }) {
  const account = useAccount(enabled);
  const value = useMemo<FairValue>(() => {
    const fairs = [...(account.data?.fairs || [])];
    const today = localToday();
    const from = addDays(today, -1);
    const to = addDays(today, 1);
    const showDays = new Set<string>();
    for (const sh of account.data?.shows || []) {
      const start = String(sh.start_date || '').slice(0, 10);
      const end = String(sh.end_date || sh.start_date || '').slice(0, 10);
      if (start && start <= to && end >= from) showDays.add(sh.organization_id);
    }
    return { fairs, fair: fairs.length === 1 ? fairs[0] : null, scope: fairs, allMode: fairs.length > 1, showDays };
  }, [account.data]);
  return <FairContext.Provider value={value}>{children}</FairContext.Provider>;
}

export const useCurrentFair = () => useContext(FairContext);

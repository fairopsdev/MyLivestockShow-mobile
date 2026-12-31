import { createContext, useContext, useMemo, type ReactNode } from 'react';

import { useAccount } from './data';
import type { Fair } from './types';

// Which fairs Home, the Ring and Results show: always every fair the account
// is linked to, together (nothing to pick first). With one fair, that fair.

type FairValue = {
  fairs: Fair[];          // every fair the account is linked to
  fair: Fair | null;      // the only fair, or null with several
  scope: Fair[];          // the fairs being shown (all of them)
  allMode: boolean;       // more than one fair
};
const FairContext = createContext<FairValue>({ fairs: [], fair: null, scope: [], allMode: false });

export function FairProvider({ children, enabled = true }: { children: ReactNode; enabled?: boolean }) {
  const account = useAccount(enabled);
  const value = useMemo<FairValue>(() => {
    const fairs = [...(account.data?.fairs || [])];
    return { fairs, fair: fairs.length === 1 ? fairs[0] : null, scope: fairs, allMode: fairs.length > 1 };
  }, [account.data]);
  return <FairContext.Provider value={value}>{children}</FairContext.Provider>;
}

export const useCurrentFair = () => useContext(FairContext);

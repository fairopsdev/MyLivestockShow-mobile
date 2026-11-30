import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { getItem, setItem } from './storage';
import { useFairs } from './data';
import type { Fair } from './types';

// The fair Show Day is working at. Remembered on this device; with only one
// fair it is chosen automatically.
export const FAIR_KEY = 'showday-fair';

type FairValue = { fairs: Fair[]; fair: Fair | null; loading: boolean; choose: (id: string | null) => void };
const FairContext = createContext<FairValue>({ fairs: [], fair: null, loading: true, choose: () => {} });

export function FairProvider({ children, enabled }: { children: ReactNode; enabled: boolean }) {
  const q = useFairs(enabled);
  const [chosen, setChosen] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    getItem(FAIR_KEY).then((v) => {
      setChosen(v);
      setReady(true);
    });
  }, []);

  const choose = useCallback((id: string | null) => {
    setChosen(id);
    setItem(FAIR_KEY, id);
  }, []);

  const value = useMemo<FairValue>(() => {
    const fairs = q.data?.fairs || [];
    const fair = fairs.find((f) => f.id === chosen) || (fairs.length === 1 ? fairs[0] : null);
    return { fairs, fair, loading: !ready || q.isLoading, choose };
  }, [q.data, q.isLoading, chosen, ready, choose]);

  return <FairContext.Provider value={value}>{children}</FairContext.Provider>;
}

export const useFair = () => useContext(FairContext);

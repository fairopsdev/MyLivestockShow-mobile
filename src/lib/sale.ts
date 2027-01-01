import { useQuery } from '@tanstack/react-query';

import { call } from './api';

// The premium sale (Fair Central's saleRing function): what I bought as a
// buyer, and a fair's live "now selling" feed.

export type SaleState = { status: 'idle' | 'live' | 'closed'; current_invoice: number | null; sale_name: string; total_lots: number };

export type BuyerFair = {
  organization_id: string; fair_name: string; slug: string;
  buyer: { id: string; buyer_id: number; name: string };
  state: SaleState;
  purchases: { invoice_number: number; seller_name: string; description: string; amount: number; buyers_on_lot: number }[];
  addons: { invoice_number: number; seller_name: string; description: string; amount: number }[];
  totals: { purchases: number; addons: number; paid: number; balance: number };
  payments: { amount: number; date: string; method: string }[];
  notes: { id: string; from_name: string; invoice_number: number; message: string; created_date: string }[];
};

export type LiveSale = SaleState & {
  position: number | null;
  current: { invoice_number: number; seller_name: string; description: string } | null;
  recent: { invoice_number: number; seller_name: string; buyer: string; amount: number | null }[];
};

export type MyLot = {
  invoice_number: number; position: number; entry_id: string; seller_name: string; description: string; animal: string;
  sold: boolean; amount: number; addon_total: number; lots_away: number | null; thanked: boolean;
  buyers: { buyer_id: number; name: string; amount: number }[]; addons: { buyer_id: number; name: string; amount: number }[];
};
export type SaleNightFair = {
  organization_id: string; fair_name: string; state: SaleState;
  current: { invoice_number: number; seller_name: string; description: string; position: number } | null;
  lots: MyLot[];
};

export const saleKeys = {
  mine: ['sale', 'mine'] as const,
  purchases: ['sale', 'purchases'] as const,
  live: (orgId: string) => ['sale', 'live', orgId] as const,
};

export const usePurchases = (enabled = true) =>
  useQuery({ queryKey: saleKeys.purchases, enabled, queryFn: () => call<{ fairs: BuyerFair[] }>('saleRing', { action: 'purchases' }) });

export const useLiveSale = (organizationId?: string, enabled = true) =>
  useQuery({
    queryKey: saleKeys.live(organizationId || ''),
    enabled: enabled && !!organizationId,
    refetchInterval: 15_000,
    queryFn: () => call<LiveSale>('saleRing', { action: 'live', organization_id: organizationId }),
  });

/** My lots in premium sales (exhibitors), live while a sale runs. */
export const useMySale = (enabled = true) =>
  useQuery({
    queryKey: saleKeys.mine,
    enabled,
    refetchInterval: (q) => ((q.state.data as { fairs: SaleNightFair[] } | undefined)?.fairs.some((f) => f.state.status === 'live') ? 15_000 : false),
    queryFn: () => call<{ fairs: SaleNightFair[] }>('saleRing', { action: 'mine' }),
  });

export const sendThanks = (entry_id: string, message: string) => call<{ ok: boolean; buyers: number; emailed: number }>('saleRing', { action: 'thank', entry_id, message });

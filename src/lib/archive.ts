import type { Account, Entry } from './types';

// What's finished and moves to Archive, so Entries and Home show only what's
// current (the same rules as the website's account):
//   - a show a week after its last day (its entries and results go with it);
//   - tickets, passes and stays the day after they end.
// Dates are calendar dates (YYYY-MM-DD) where the person is.
export const SHOW_ARCHIVE_DAYS = 7;

export function localToday(now = new Date()) {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}
const day = (d?: string | null) => (d ? String(d).slice(0, 10) : '');
export function addDays(date: string, n: number) {
  const [y, m, d] = day(date).split('-').map(Number);
  if (!y || !m || !d) return '';
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

type Dated = { start_date?: string | null; end_date?: string | null };
export function showArchived(show: Dated | undefined, today = localToday()) {
  const end = day(show?.end_date || show?.start_date);
  return !!end && addDays(end, SHOW_ARCHIVE_DAYS) <= today;
}
const over = (end: string, today: string) => !!end && end < today;
export const stayArchived = (r: Dated, today = localToday()) => over(day(r?.end_date || r?.start_date), today);
export const passArchived = (p: { event_end_date?: string | null }, today = localToday()) => over(day(p?.event_end_date), today);
export function ticketArchived(t: { event_end_date?: string | null; sale_date?: string | null }, today = localToday()) {
  const end = day(t?.event_end_date);
  if (end) return over(end, today);
  const sold = day(t?.sale_date);
  return !!sold && sold.slice(0, 4) < today.slice(0, 4);
}

export function splitAccount(data: Account | undefined, today = localToday()) {
  const shows = data?.shows || [];
  const archivedShowIds = new Set(shows.filter((s) => showArchived(s, today)).map((s) => s.id));
  const isArchived = (e: Pick<Entry, 'show_id'>) => archivedShowIds.has(e.show_id);
  return {
    today,
    archivedShowIds,
    currentEntries: (data?.entries || []).filter((e) => !isArchived(e)),
    archivedEntries: (data?.entries || []).filter(isArchived),
    archivedTickets: (data?.tickets || []).filter((t) => ticketArchived(t, today)),
    archivedStays: (data?.reservations || []).filter((r) => stayArchived(r, today)),
    currentPasses: (data?.passes || []).filter((p) => !passArchived(p, today)),
    archivedPasses: (data?.passes || []).filter((p) => passArchived(p, today)),
  };
}

// In the cart: as the Cart screen counts it.
export const inCart = (e: Pick<Entry, 'status'>) => e.status === 'cart';

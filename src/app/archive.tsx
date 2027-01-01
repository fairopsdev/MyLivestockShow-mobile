import { useMemo, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { Badge, Card, Empty, Loading, Muted, Notice, Screen } from '@/components/ui';
import { errorText } from '@/lib/api';
import { splitAccount } from '@/lib/archive';
import { useAccount } from '@/lib/data';
import { date, entryTitle, money, placingText } from '@/lib/format';
import { colors, radius, space } from '@/lib/theme';
import type { Entry, Result } from '@/lib/types';
import { fonts } from '@/lib/fonts';

const TAG = {
  show: { label: 'Show', fg: colors.green, bg: colors.greenSoft },
  tickets: { label: 'Tickets', fg: colors.red, bg: colors.redSoft },
  stay: { label: 'Stay', fg: '#7A3E6B', bg: '#F4E9F1' },
};
const yearOf = (...ds: (string | null | undefined)[]) => {
  for (const d of ds) { const y = Number(String(d || '').slice(0, 4)); if (y > 1990) return String(y); }
  return 'Undated';
};
const range = (a?: string | null, b?: string | null) => (a ? (b && b !== a ? `${date(a)} – ${date(b)}` : date(a)) : '');

// Archive: finished shows (a week after their last day) with the family's
// entries, placings and premiums, and past tickets and stays (the day after
// they end), year by year, at every fair. The same as the website's Archive.
export default function Archive() {
  const account = useAccount();
  const [q, setQ] = useState('');

  const years = useMemo(() => {
    const data = account.data;
    if (!data) return [];
    const split = splitAccount(data);
    const fairs = new Map((data.fairs || []).map((f) => [f.id, f.name]));
    const shows = new Map((data.shows || []).map((s) => [s.id, s]));
    const resultByEntry = new Map<string, Result>();
    for (const r of data.results || []) if (r.entry_id && (!resultByEntry.has(r.entry_id) || r.is_champion)) resultByEntry.set(r.entry_id, r);
    const term = q.trim().toLowerCase();
    const byYear = new Map<string, { shows: Map<string, { title: string; sub: string; rows: Entry[] }>; bought: { key: string; kind: 'tickets' | 'stay'; title: string; sub: string; amount: string }[] }>();
    const yearBox = (y: string) => {
      if (!byYear.has(y)) byYear.set(y, { shows: new Map(), bought: [] });
      return byYear.get(y)!;
    };
    for (const e of split.archivedEntries) {
      if (['cart', 'draft', 'withdrawn', 'refunded'].includes(e.status)) continue;
      const show = shows.get(e.show_id);
      const hay = [entryTitle(e), e.class_name, e.show_name, fairs.get(e.organization_id)].filter(Boolean).join(' ').toLowerCase();
      if (term && !hay.includes(term)) continue;
      const box = yearBox(yearOf(show?.start_date, e.created_date)).shows;
      if (!box.has(e.show_id)) box.set(e.show_id, { title: show?.name || e.show_name || 'Show', sub: [fairs.get(e.organization_id), range(show?.start_date, show?.end_date)].filter(Boolean).join(' · '), rows: [] });
      box.get(e.show_id)!.rows.push(e);
    }
    for (const t of split.archivedTickets) {
      const title = t.event_name || 'Tickets';
      if (term && !`${title} ${fairs.get(t.organization_id) || ''}`.toLowerCase().includes(term)) continue;
      yearBox(yearOf(t.event_end_date, t.sale_date)).bought.push({ key: `t-${t.id}`, kind: 'tickets', title, sub: [fairs.get(t.organization_id), t.event_start_date ? range(t.event_start_date, t.event_end_date) : date(t.sale_date)].filter(Boolean).join(' · '), amount: money(t.total) });
    }
    for (const r of split.archivedStays) {
      const title = [r.resource_name || 'Reservation', r.event_name].filter(Boolean).join(' · ');
      if (term && !`${title} ${fairs.get(r.organization_id) || ''}`.toLowerCase().includes(term)) continue;
      yearBox(yearOf(r.start_date)).bought.push({ key: `r-${r.id}`, kind: 'stay', title, sub: [fairs.get(r.organization_id), range(r.start_date, r.end_date)].filter(Boolean).join(' · '), amount: money(r.total_amount) });
    }
    return [...byYear.entries()]
      .sort((a, b) => (a[0] === 'Undated' ? 1 : b[0] === 'Undated' ? -1 : b[0].localeCompare(a[0])))
      .map(([year, v]) => {
        const list = [...v.shows.values()];
        const premiums = list.flatMap((g) => g.rows).reduce((s, e) => s + Number(resultByEntry.get(e.id)?.premium || 0) + Number(resultByEntry.get(e.id)?.added_money || 0), 0);
        return { year, shows: list, bought: v.bought, premiums };
      });
  }, [account.data, q]);

  return (
    <Screen refreshing={account.isRefetching} onRefresh={() => account.refetch()}>
      <Muted>Finished shows with your entries, placings and premiums. Shows move here a week after their last day; tickets and stays the day after they end.</Muted>
      <TextInput value={q} onChangeText={setQ} placeholder="Name, animal or show" placeholderTextColor={colors.faint}
        style={s.search} accessibilityLabel="Search the archive" clearButtonMode="while-editing" />
      {account.isLoading ? <Loading /> : null}
      {account.error ? <Notice tone="error">{errorText(account.error)}</Notice> : null}
      {!account.isLoading && !years.length ? (
        <Empty icon="archive-outline" title={q.trim() ? 'Nothing matches' : 'Nothing in the archive yet'}
          body={q.trim() ? 'Try another name, animal or show.' : 'A week after a show you were in ends, your entries, placings and premiums move here.'} />
      ) : null}
      {years.map((y) => (
        <View key={y.year} style={{ gap: space.sm }}>
          <View style={s.yearRow}>
            <Text style={s.year}>{y.year}</Text>
            {y.premiums > 0 ? <Text style={s.prem}>{money(y.premiums)} in premiums</Text> : null}
          </View>
          {y.shows.map((g, i) => (
            <Card key={g.title + i} accent={i % 2 ? 'gold' : 'blue'} style={{ gap: 4 }}>
              <View style={s.head}>
                <View style={{ flex: 1 }}>
                  <Text style={s.title}>{g.title}</Text>
                  {g.sub ? <Muted>{g.sub}</Muted> : null}
                </View>
                <Badge label={TAG.show.label} fg={TAG.show.fg} bg={TAG.show.bg} />
              </View>
              {g.rows.map((e) => {
                const r = resultByEntryFor(account.data?.results || [], e.id);
                return (
                  <View key={e.id} style={s.row}>
                    <View style={{ flex: 1 }}>
                      <Text style={s.rowTitle} numberOfLines={1}>{entryTitle(e)}</Text>
                      <Muted numberOfLines={1}>{e.class_name || ''}</Muted>
                    </View>
                    {r ? <Badge label={placingText(r)} fg={colors.navy} bg={colors.goldSoft} /> : null}
                  </View>
                );
              })}
            </Card>
          ))}
          {y.bought.map((b, i) => (
            <Card key={b.key} accent={(y.shows.length + i) % 2 ? 'gold' : 'blue'} style={{ gap: 4 }}>
              <View style={s.head}>
                <View style={{ flex: 1 }}>
                  <Text style={s.title}>{b.title}</Text>
                  {b.sub ? <Muted>{b.sub}</Muted> : null}
                </View>
                <Badge label={TAG[b.kind].label} fg={TAG[b.kind].fg} bg={TAG[b.kind].bg} />
              </View>
              <Muted>{b.amount}</Muted>
            </Card>
          ))}
        </View>
      ))}
    </Screen>
  );
}

function resultByEntryFor(results: Result[], entryId: string) {
  return results.find((r) => r.entry_id === entryId && r.is_champion) || results.find((r) => r.entry_id === entryId) || null;
}

const s = StyleSheet.create({
  search: { height: 44, borderWidth: 1, borderColor: '#9AA5B6', borderRadius: radius.sm, paddingHorizontal: space.md, backgroundColor: '#fff', fontSize: 16, color: colors.text },
  yearRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', borderBottomWidth: 2, borderBottomColor: colors.navy, paddingBottom: 4, marginTop: space.sm },
  year: { fontSize: 22, fontFamily: fonts.heading, color: colors.navy },
  prem: { fontSize: 14, fontFamily: fonts.bold, color: colors.green },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  title: { fontSize: 16, fontFamily: fonts.heading, color: colors.navy },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingTop: 8, borderTopWidth: 0.5, borderTopColor: colors.line },
  rowTitle: { fontSize: 15, fontFamily: fonts.bold, color: colors.text },
});

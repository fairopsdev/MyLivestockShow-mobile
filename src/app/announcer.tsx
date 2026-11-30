import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { callPublic } from '@/lib/api';
import { backNumber, ordinal } from '@/showday/lib/format';
import { colors, radius, space } from '@/showday/lib/theme';
import type { Ring } from '@/showday/lib/types';

// The announcer screen: every ring at a fair, what's in it now, and the last
// posted placings, in big type for the PA booth or a TV. No sign-in; it only
// shows what the fair's public results page shows.
//   /announcer?fair=<fair's web address name or id>[&ring=<ring id>]

type Board = { org: { id: string; name: string } | null; shows: { id: string; name: string }[]; rings: Ring[] };
type Placing = { entry_number: string | number | null; exhibitor_name: string | null; animal_name: string | null; placing: number | null; award: string | null; ribbon_group: string | null };

export default function Announcer() {
  const { fair, ring: onlyRing } = useLocalSearchParams<{ fair?: string; ring?: string }>();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const cols = width >= 1400 ? 3 : width >= 900 ? 2 : 1;

  const board = useQuery({
    queryKey: ['announcer', fair],
    enabled: !!fair,
    refetchInterval: 10_000,
    queryFn: () => callPublic<Board>('ringLive', { action: 'board', subdomain: fair }),
  });

  const rings = (board.data?.rings || []).filter((r) => !onlyRing || r.id === onlyRing);
  // For each ring: the class in the ring and the class just finished.
  const wanted = rings.map((r) => {
    const done = r.queue.filter((q) => q.state === 'done');
    const last = done.sort((a, b) => String(b.finished_at || '').localeCompare(String(a.finished_at || '')))[0];
    return { ring: r, current: r.current_class_id, last: last?.class_id || null, lastName: last?.class_name || '' };
  });
  const byShow: Record<string, string[]> = {};
  wanted.forEach((w) => [w.current, w.last].forEach((c) => { if (c) (byShow[w.ring.show_id] ||= []).push(c); }));

  const placings = useQuery({
    queryKey: ['announcer-placings', fair, JSON.stringify(byShow)],
    enabled: Object.keys(byShow).length > 0,
    refetchInterval: 10_000,
    queryFn: async () => {
      const out: Record<string, Placing[]> = {};
      for (const [showId, classIds] of Object.entries(byShow)) {
        const res = await callPublic<{ placings: Record<string, Placing[]> }>('ringLive', { showId, classIds: [...new Set(classIds)] });
        Object.assign(out, res.placings || {});
      }
      return out;
    },
  });

  if (!fair) return <Message text="Add ?fair= and your fair's name to the address, e.g. /announcer?fair=nwadf" />;
  if (board.isLoading) return <Message text="Loading…" />;
  if (!board.data?.org) return <Message text="We couldn't find that fair." />;

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.navy }} contentContainerStyle={{ padding: space.xl, paddingTop: insets.top + space.xl, gap: space.xl }}>
      <View style={s.head}>
        <Text style={s.fair}>{board.data.org.name}</Text>
        <Text style={s.live}>● LIVE</Text>
      </View>
      {!rings.length ? <Text style={s.empty}>No rings are running right now.</Text> : null}
      <View style={[s.grid, { gap: space.xl }]}>
        {wanted.map(({ ring, current, last, lastName }) => {
          const nowRows = current ? placings.data?.[current] || [] : [];
          const lastRows = last ? placings.data?.[last] || [] : [];
          const upNext = ring.queue.find((q) => q.state === 'queued');
          return (
            <View key={ring.id} style={[s.ring, { width: cols === 1 ? '100%' : cols === 2 ? '48.5%' : '31.8%' }]}>
              <Text style={s.ringName}>{ring.name}{ring.status === 'paused' ? '  · paused' : ''}</Text>
              <Text style={s.label}>IN THE RING</Text>
              <Text style={s.now}>{ring.current_class_name || 'Nothing right now'}</Text>
              {nowRows.length ? <Rows rows={nowRows} /> : null}
              {upNext ? <Text style={s.next}>Next: {upNext.class_name}</Text> : null}
              {last && lastRows.length ? (
                <View style={s.last}>
                  <Text style={s.label}>RESULTS · {lastName.toUpperCase()}</Text>
                  <Rows rows={lastRows} />
                </View>
              ) : null}
            </View>
          );
        })}
      </View>
      <Text style={s.foot}>Updates every 10 seconds · Fair Central Show Day</Text>
    </ScrollView>
  );
}

function Rows({ rows }: { rows: Placing[] }) {
  return (
    <View style={{ gap: 6, marginTop: 4 }}>
      {rows.slice(0, 6).map((r, i) => (
        <View key={i} style={s.row}>
          <Text style={s.place}>{r.placing ? ordinal(r.placing) : r.ribbon_group ? r.ribbon_group[0].toUpperCase() + r.ribbon_group.slice(1) : '—'}</Text>
          <View style={{ flex: 1 }}>
            <Text style={s.who} numberOfLines={1}>{[backNumber(r.entry_number), r.exhibitor_name].filter(Boolean).join('  ')}</Text>
            {r.animal_name || r.award ? <Text style={s.what} numberOfLines={1}>{[r.animal_name, r.award].filter(Boolean).join(' · ')}</Text> : null}
          </View>
        </View>
      ))}
    </View>
  );
}

function Message({ text }: { text: string }) {
  return (
    <View style={{ flex: 1, backgroundColor: colors.navy, alignItems: 'center', justifyContent: 'center', padding: space.xl }}>
      <Text style={{ color: '#fff', fontSize: 22, textAlign: 'center' }}>{text}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  fair: { color: '#fff', fontSize: 34, fontWeight: '800', letterSpacing: -0.5, flex: 1 },
  live: { color: colors.gold, fontSize: 18, fontWeight: '800', letterSpacing: 2 },
  empty: { color: '#C9D4E8', fontSize: 24 },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  ring: { backgroundColor: '#1D3560', borderRadius: radius.lg, padding: space.xl, gap: 6 },
  ringName: { color: colors.gold, fontSize: 26, fontWeight: '800' },
  label: { color: '#8FB8E8', fontSize: 14, fontWeight: '800', letterSpacing: 1.5, marginTop: 8 },
  now: { color: '#fff', fontSize: 34, fontWeight: '800', letterSpacing: -0.5, lineHeight: 40 },
  next: { color: '#C9D4E8', fontSize: 18, marginTop: 4 },
  last: { borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.15)', marginTop: 12, paddingTop: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  place: { width: 70, color: colors.gold, fontSize: 24, fontWeight: '800' },
  who: { color: '#fff', fontSize: 22, fontWeight: '700' },
  what: { color: '#C9D4E8', fontSize: 17 },
  foot: { color: '#6F86AE', fontSize: 14, textAlign: 'center' },
});

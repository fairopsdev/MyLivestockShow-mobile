import * as WebBrowser from 'expo-web-browser';
import { StyleSheet, Text, View } from 'react-native';

import { Card, Muted } from '@/components/ui';
import { localToday } from '@/lib/archive';
import { WEB_URL } from '@/lib/config';
import { colors, radius, space } from '@/lib/theme';
import type { Fair, PostedClass } from '@/lib/types';
import { fonts } from '@/lib/fonts';

// "Your classes are posted": once a fair publishes its class lists (Class
// breaks), each of the family's entries with its class number, weight range
// and head count, and a link to every class. Until the show ends.
export function PostedClasses({ rows, fairs }: { rows: PostedClass[]; fairs: Fair[] }) {
  const today = localToday();
  const live = rows.filter((r) => !r.show_end_date || r.show_end_date.slice(0, 10) >= today);
  if (!live.length) return null;
  const groups: (PostedClass & { rows: PostedClass[] })[] = [];
  for (const r of live) {
    let g = groups.find((x) => x.show_id === r.show_id && x.department_id === r.department_id);
    if (!g) groups.push((g = { ...r, rows: [] }));
    g.rows.push(r);
  }
  return (
    <>
      {groups.slice(0, 3).map((g) => {
        const fair = fairs.find((f) => f.id === g.organization_id);
        const url = `${WEB_URL}/public/shows/${g.show_id}?tab=class-lists${fair?.slug ? `&fair=${encodeURIComponent(fair.slug)}` : ''}`;
        const fresh = String(g.published_at || '').slice(0, 10) === today;
        return (
          <Card key={`${g.show_id}-${g.department_id}`} accent="gold" style={{ gap: space.sm }}>
            {fresh ? <Text style={s.fresh}>New · posted today</Text> : null}
            <Text style={s.title}>Your classes are posted</Text>
            <Muted>{[fair?.name, g.show_name, g.department_name].filter(Boolean).join(' · ')}</Muted>
            {g.rows.map((r, i) => (
              <View key={r.entry_id} style={[s.tile, { borderLeftColor: i % 2 ? colors.brandGold : colors.brandBlue }]}>
                <Text style={s.cls}>{r.class_number != null ? `Class ${r.class_number}` : r.class_name}</Text>
                <Text style={s.who} numberOfLines={1}>{[r.exhibitor_name, r.animal_name].filter(Boolean).join(' · ')}</Text>
                <Muted numberOfLines={1}>{[r.class_number != null ? r.class_name : '', r.range, r.head ? `${r.head} head` : ''].filter(Boolean).join(' · ')}</Muted>
              </View>
            ))}
            <Text style={s.link} onPress={() => WebBrowser.openBrowserAsync(url)} accessibilityRole="link">See all classes</Text>
          </Card>
        );
      })}
    </>
  );
}

const s = StyleSheet.create({
  fresh: { alignSelf: 'flex-start', backgroundColor: colors.amberSoft, color: colors.amber, fontSize: 12, fontFamily: fonts.heading, paddingHorizontal: 10, paddingVertical: 2, borderRadius: radius.pill, overflow: 'hidden' },
  title: { fontSize: 18, fontFamily: fonts.heading, color: colors.navy },
  tile: { borderWidth: 1, borderColor: colors.line, borderLeftWidth: 4, borderRadius: radius.sm, paddingHorizontal: space.md, paddingVertical: space.sm },
  cls: { fontSize: 20, fontFamily: fonts.heading, color: colors.navy },
  who: { fontSize: 14, fontFamily: fonts.bold, color: colors.text },
  link: { color: colors.brandBlue, fontFamily: fonts.heading, fontSize: 15, paddingVertical: 4 },
});

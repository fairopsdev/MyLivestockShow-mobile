import { router } from 'expo-router';
import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { EntryCard } from '@/components/EntryCard';
import { Button, Card, Empty, Loading, Muted, Notice, Screen } from '@/components/ui';
import { errorText } from '@/lib/api';
import { inCart, splitAccount } from '@/lib/archive';
import { useAccount } from '@/lib/data';
import { money } from '@/lib/format';
import { colors, radius, space } from '@/lib/theme';
import type { Entry } from '@/lib/types';
import { fonts } from '@/lib/fonts';

// Entries at every fair, a heading per fair, for shows coming up or under
// way. A week after a show's last day it moves to Archive. A fair with
// entries waiting in the cart says "Checkout needed" (each fair is paid on
// its own). The same as the website's Entries page.
export default function Entries() {
  const account = useAccount();
  const fairs = useMemo(() => {
    const data = account.data;
    if (!data) return [];
    const { currentEntries } = splitAccount(data);
    return (data.fairs || [])
      .map((f) => {
        const mine = currentEntries.filter((e) => e.organization_id === f.id && e.status !== 'draft');
        const cart = mine.filter(inCart);
        const shows = new Map<string, { title: string; items: Entry[] }>();
        for (const e of mine.filter((x) => !inCart(x))) {
          const g = shows.get(e.show_id) || { title: e.show_name || 'Show', items: [] };
          g.items.push(e);
          shows.set(e.show_id, g);
        }
        return { fair: f, cart, shows: [...shows.values()] };
      })
      .filter((x) => x.cart.length || x.shows.length)
      .sort((a, b) => a.fair.name.localeCompare(b.fair.name));
  }, [account.data]);

  return (
    <Screen refreshing={account.isRefetching} onRefresh={() => account.refetch()}>
      <Button title="Enter a show" icon="add" onPress={() => router.push('/enter')} />
      <Muted>Shows coming up or under way. A week after a show&apos;s last day, it moves to Archive.</Muted>
      {account.isLoading ? <Loading /> : null}
      {account.error ? <Notice tone="error">{errorText(account.error)}</Notice> : null}
      {!account.isLoading && !fairs.length ? (
        <Empty icon="ribbon-outline" title="No entries coming up" body="Entries you send to a show appear here. Past shows are in Archive."
          action={<Button title="Open Archive" variant="secondary" icon="archive" onPress={() => router.push('/archive')} />} />
      ) : null}
      {fairs.map(({ fair, cart, shows }) => (
        <View key={fair.id} style={{ gap: space.sm }}>
          <View style={s.fairRow}>
            <Text style={s.fair} numberOfLines={2}>{fair.name}</Text>
            {cart.length ? <Text style={s.tag}>Checkout needed</Text> : null}
          </View>
          {cart.length ? (
            <Card accent="gold" onPress={() => router.push('/cart')} style={{ backgroundColor: '#FDF6E9' }}>
              <Text style={s.cartTitle}>
                {cart.length} in your cart · {money(cart.reduce((t, e) => t + Number(e.total_fee ?? e.entry_fee ?? 0), 0))}
              </Text>
              <Muted>Not sent yet. Tap to check out. Each fair is paid on its own.</Muted>
            </Card>
          ) : null}
          {shows.map((g, i) => (
            <View key={g.title + i} style={{ gap: space.sm }}>
              <Text style={s.show}>{g.title}</Text>
              {g.items.map((e) => <EntryCard key={e.id} entry={e} />)}
            </View>
          ))}
        </View>
      ))}
      <Text style={s.archive} onPress={() => router.push('/archive')}>Finished shows are in Archive</Text>
    </Screen>
  );
}

const s = StyleSheet.create({
  fairRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: space.sm, marginTop: space.sm },
  fair: { fontSize: 20, fontFamily: fonts.heading, color: colors.navy, flexShrink: 1 },
  tag: { backgroundColor: colors.red, color: '#fff', fontSize: 12, fontFamily: fonts.heading, paddingHorizontal: 10, paddingVertical: 3, borderRadius: radius.pill, overflow: 'hidden' },
  cartTitle: { fontFamily: fonts.heading, color: colors.amber, fontSize: 16 },
  show: { fontSize: 13, fontFamily: fonts.heading, color: colors.muted, textTransform: 'uppercase', letterSpacing: 1 },
  archive: { color: colors.brandBlue, fontFamily: fonts.bold, fontSize: 15, textAlign: 'center', paddingVertical: space.md },
});

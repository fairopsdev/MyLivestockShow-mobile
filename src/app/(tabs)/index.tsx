import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Countdown, IconCircle, daysUntil } from '@/components/brand';
import { PostedClasses } from '@/components/PostedClasses';
import { SaleNight } from '@/components/SaleNight';
import { Badge, Button, Card, Empty, Loading, Muted, Row, Screen, SectionTitle, type IconName } from '@/components/ui';
import { accountName } from '@/lib/api';
import { useLayout } from '@/lib/appConfig';
import { localToday } from '@/lib/archive';
import { useAuth } from '@/lib/auth';
import { useAccount, useConversations, useDocuments, useFairsData, useNotifications, useRings, useWeighIn } from '@/lib/data';
import { useCurrentFair } from '@/lib/fair';
import { ago, date, entryTitle, money, placingText } from '@/lib/format';
import { pushPermission, registerForPush, type PushState } from '@/lib/push';
import { colors, radius, space } from '@/lib/theme';
import { fonts } from '@/lib/fonts';
import { useScreenFocused } from '@/lib/useScreenFocused';

type Todo = { key: string; icon: IconName; color: string; title: string; subtitle: string; go: () => void };

export default function Home() {
  const { user } = useAuth();
  const { scope, allMode, showDays } = useCurrentFair();
  const ids = scope.map((f) => f.id);
  const account = useAccount();
  const fairData = useFairsData(ids);
  const focused = useScreenFocused();
  const rings = useRings(ids, { active: focused, current: showDays });
  const weigh = useWeighIn();
  const docs = useDocuments();
  const convs = useConversations();
  const notes = useNotifications();
  const [push, setPush] = useState<PushState | null>(null);

  useEffect(() => {
    pushPermission().then(setPush).catch(() => null);
  }, []);

  const refreshing = account.isRefetching || fairData.some((q) => q.isRefetching) || rings.some((q) => q.isRefetching);
  const refresh = () => {
    account.refetch();
    fairData.forEach((q) => q.refetch());
    rings.forEach((q) => q.refetch());
    weigh.refetch();
    docs.refetch();
    convs.refetch();
    notes.refetch();
  };

  const entries = account.data?.entries || [];
  const todos: Todo[] = [];
  const fixes = entries.filter((e) => e.status === 'needs_correction');
  fixes.forEach((e) => todos.push({
    key: `fix-${e.id}`, icon: 'alert-circle', color: colors.red, title: `Fix your entry: ${entryTitle(e)}`,
    subtitle: e.admin_notes || `${e.class_name || ''} ${e.show_name ? `· ${e.show_name}` : ''}`.trim(),
    go: () => router.push({ pathname: '/entry/[id]', params: { id: e.id } }),
  }));
  const cart = entries.filter((e) => e.status === 'cart');
  if (cart.length) todos.push({
    key: 'cart', icon: 'cart', color: colors.amber, title: `Checkout needed: ${cart.length} ${cart.length === 1 ? 'entry' : 'entries'}`,
    subtitle: 'Check out to send them to the show office.', go: () => router.push('/cart'),
  });
  const needWeight = (weigh.data || []).filter((w) => w.can_submit_now && ['not_weighed', 'voided'].includes(w.weight_status));
  if (needWeight.length) todos.push({
    key: 'weigh', icon: 'speedometer', color: colors.blue, title: `Submit ${needWeight.length} ${needWeight.length === 1 ? 'weight' : 'weights'}`,
    subtitle: 'Weigh-in is open now.', go: () => router.navigate('/weigh-in'),
  });
  const toSign = (docs.data || []).filter((d) => ['sent', 'delivered'].includes(d.status));
  if (toSign.length) todos.push({
    key: 'sign', icon: 'create', color: colors.navy, title: `${toSign.length} ${toSign.length === 1 ? 'document' : 'documents'} to sign`,
    subtitle: toSign.map((d) => d.document_name).join(', '), go: () => router.push('/documents'),
  });
  const unreadConvs = (convs.data || []).filter((c) => c.unread);
  if (unreadConvs.length) todos.push({
    key: 'msg', icon: 'chatbubbles', color: colors.green, title: `${unreadConvs.length} new ${unreadConvs.length === 1 ? 'reply' : 'replies'} from the show office`,
    subtitle: unreadConvs[0].subject, go: () => router.push('/messages'),
  });

  // Every fair in view, together. With more than one fair each item says which fair it is.
  const where = (fairIndex: number, ringName: string) => (allMode ? `${scope[fairIndex]?.name} · ${ringName}` : ringName);
  const myClasses = rings
    .flatMap((q, i) => (q.data?.my_classes || []).map((c) => ({ ...c, where: where(i, c.ring_name) })))
    .sort((a, b) => a.classes_ahead - b.classes_ahead);
  const upNext = myClasses.filter((c) => c.state !== 'later').slice(0, 3);
  const later = myClasses.filter((c) => c.state === 'later');
  const placed = fairData
    .flatMap((q, i) => (q.data?.entries || []).filter((e) => e.result).map((e) => ({ ...e, fairName: scope[i]?.name })))
    .sort((a, b) => (b.created_date || '').localeCompare(a.created_date || ''))
    .slice(0, allMode ? 5 : 3);
  // Premiums (once a fair publishes them) and premium sale purchases, for the fairs in view.
  const inView = new Set(ids);
  const premiums = (account.data?.premiums || []).filter((p) => inView.has(p.organization_id));
  const purchases = (account.data?.premium_sale || []).filter((p) => inView.has(p.organization_id));
  const fairNameOf = (id: string) => scope.find((f) => f.id === id)?.name || '';
  const first = accountName(user).first;
  const unread = notes.data?.unread || 0;
  const layout = useLayout();
  const today = localToday();
  const nextShow = (account.data?.shows || [])
    .filter((sh) => inView.has(sh.organization_id) && sh.start_date && (sh.end_date || sh.start_date).slice(0, 10) >= today)
    .sort((a, b) => String(a.start_date).localeCompare(String(b.start_date)))[0];
  const showEntries = nextShow ? entries.filter((e) => e.show_id === nextShow.id && !['cart', 'draft', 'withdrawn', 'scratched'].includes(e.status)) : [];
  const animals = showEntries.filter((e) => e.kind !== 'creative').length;
  const creative = showEntries.filter((e) => e.kind === 'creative').length;
  const days = nextShow ? daysUntil(nextShow.start_date) ?? 0 : 0;
  const fairOfShow = nextShow ? fairNameOf(nextShow.organization_id) || scope.find((f) => f.id === nextShow.organization_id)?.name || '' : '';

  return (
    <Screen refreshing={refreshing} onRefresh={refresh}>
      <View style={s.hello}>
        <View style={{ flex: 1 }}>
          <Text style={s.helloText}>{first ? `Hi, ${first}` : 'Welcome'}</Text>
          {scope.length > 1 ? <Muted>Your {scope.length} fairs</Muted> : scope[0] ? <Muted>{scope[0].name}</Muted> : null}
        </View>
        <Pressable onPress={() => router.push('/notifications')} style={s.bell} accessibilityLabel="Notifications">
          <Ionicons name="notifications" size={22} color={colors.navy} />
          {unread ? <View style={s.dot}><Text style={s.dotText}>{unread > 9 ? '9+' : unread}</Text></View> : null}
        </Pressable>
      </View>

      {push === 'undetermined' ? (
        <Card accent="gold" style={{ backgroundColor: colors.goldSoft, borderColor: colors.gold }}>
          <Text style={s.cardTitle}>Know when your class is up</Text>
          <Muted>Get a notification when your entry is approved, your weight is official, your class is on deck and results are posted.</Muted>
          <Button title="Turn on notifications" icon="notifications" onPress={async () => setPush(await registerForPush({ ask: true }))} />
        </Card>
      ) : null}

      {layout.maintenance_message ? (
        <Card accent="gold"><Text style={s.cardTitle}>Heads up</Text><Muted>{layout.maintenance_message}</Muted></Card>
      ) : null}

      {layout.sections.includes('next_show') && nextShow ? (
        <View style={s.next} accessibilityLabel={`Next show: ${nextShow.name}`}>
          <View style={{ height: 4, backgroundColor: colors.brandGold }} />
          <View style={{ padding: space.lg, gap: space.md }}>
            <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space.md }}>
              <View style={{ flex: 1 }}>
                <View style={s.nextBadge}><Text style={s.nextBadgeText}>{days <= 0 ? 'SHOW TIME' : 'NEXT SHOW'}</Text></View>
                <Text style={s.nextFair}>{fairOfShow || nextShow.name}</Text>
                <Text style={s.nextSub}>{[fairOfShow ? nextShow.name : '', `${date(nextShow.start_date, { month: 'short', day: 'numeric' })}${nextShow.end_date && nextShow.end_date !== nextShow.start_date ? `–${date(nextShow.end_date, { month: 'short', day: 'numeric' })}` : ''}`].filter(Boolean).join(' · ')}</Text>
              </View>
              {days > 0 ? <Countdown days={days} /> : null}
            </View>
            <View style={{ flexDirection: 'row', gap: space.sm }}>
              <View style={s.stat}><Text style={s.statNum}>{animals}</Text><Text style={s.statLabel}>{animals === 1 ? 'animal entered' : 'animals entered'}</Text></View>
              {creative ? <View style={s.stat}><Text style={s.statNum}>{creative}</Text><Text style={s.statLabel}>creative arts</Text></View> : null}
              {nextShow.weigh_in_enabled ? <View style={s.stat}><Text style={s.statNum}>{date(nextShow.start_date, { month: 'short', day: 'numeric' })}</Text><Text style={s.statLabel}>weigh-in</Text></View> : null}
            </View>
            <View style={{ flexDirection: 'row', gap: space.sm }}>
              <Pressable onPress={() => router.navigate('/entries')} accessibilityRole="button" style={[s.nextBtn, { backgroundColor: colors.brandGold }]}><Text style={[s.nextBtnText, { color: colors.navy }]}>My entries</Text></Pressable>
              <Pressable onPress={() => router.navigate({ pathname: '/live', params: { tab: 'ring' } })} accessibilityRole="button" style={[s.nextBtn, { borderWidth: 1, borderColor: 'rgba(255,255,255,0.4)' }]}><Text style={[s.nextBtnText, { color: '#fff' }]}>The ring</Text></Pressable>
            </View>
          </View>
        </View>
      ) : null}

      {layout.sections.includes('sale') ? <SaleNight /> : null}

      {upNext.map((c) => (
        <Card key={`${c.ring_id}-${c.class_id}`} onPress={() => router.navigate({ pathname: '/live', params: { tab: 'ring' } })}
          accent="gold" style={c.state === 'in_ring' ? s.inRing : s.onDeck}>
          <Text style={[s.upLabel, { color: c.state === 'in_ring' ? '#fff' : colors.navy }]}>
            {c.state === 'in_ring' ? 'IN THE RING NOW' : 'ON DECK'} · {c.where}
          </Text>
          <Text style={[s.upClass, { color: c.state === 'in_ring' ? '#fff' : colors.navy }]}>{c.class_name}</Text>
          <Text style={{ color: c.state === 'in_ring' ? '#E8EEF8' : colors.muted }}>
            {c.mine.map((m) => [m.entry_number ? `#${m.entry_number}` : '', m.animal_name || m.exhibitor_name].filter(Boolean).join(' ')).join(' · ')}
          </Text>
        </Card>
      ))}

      <PostedClasses rows={account.data?.posted_classes || []} fairs={account.data?.fairs || []} />

      <SectionTitle>Needs your attention</SectionTitle>
      {account.isLoading ? (
        <Loading />
      ) : todos.length ? (
        <Card accent="gold" style={{ padding: 0 }}>
          {todos.map((t, i) => (
            <Pressable key={t.key} onPress={t.go} accessibilityRole="button" style={({ pressed }) => [s.todo, i < todos.length - 1 && s.rowLine, pressed && { opacity: 0.7 }]}>
              <IconCircle name={t.icon} bg={`${t.color}1A`} fg={t.color} size={38} />
              <View style={{ flex: 1 }}>
                <Text style={s.todoTitle}>{t.title}</Text>
                {t.subtitle ? <Muted style={{ fontSize: 13 }} numberOfLines={2}>{t.subtitle}</Muted> : null}
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.faint} />
            </Pressable>
          ))}
        </Card>
      ) : (
        <Card>
          <Text style={s.cardTitle}>You&apos;re all caught up</Text>
          <Muted>Nothing needs your attention right now.</Muted>
        </Card>
      )}

      {later.length ? (
        <>
          <SectionTitle>Coming up in the ring</SectionTitle>
          <Card style={{ padding: 0 }}>
            {later.slice(0, 5).map((c, i, arr) => (
              <Row key={`${c.ring_id}-${c.class_id}`} icon="time" title={c.class_name}
                subtitle={`${c.where} · ${c.classes_ahead} ${c.classes_ahead === 1 ? 'class' : 'classes'} ahead`}
                onPress={() => router.navigate({ pathname: '/live', params: { tab: 'ring' } })} last={i === arr.length - 1} />
            ))}
          </Card>
        </>
      ) : null}

      {placed.length ? (
        <>
          <SectionTitle action={<Text style={s.more} onPress={() => router.navigate({ pathname: '/live', params: { tab: 'results' } })}>All results</Text>}>
            Latest results
          </SectionTitle>
          <Card style={{ padding: 0 }}>
            {placed.map((e, i) => (
              <Row key={e.id} icon={e.result?.is_champion ? 'trophy' : 'ribbon'} iconColor={colors.gold} title={entryTitle(e)}
                subtitle={[e.class_name, allMode ? e.fairName : ''].filter(Boolean).join(' · ')} right={<Badge label={placingText(e.result)} fg={colors.navy} bg={colors.goldSoft} />}
                onPress={() => router.push({ pathname: '/entry/[id]', params: { id: e.id } })} last={i === placed.length - 1} />
            ))}
          </Card>
        </>
      ) : null}

      {premiums.length ? (
        <>
          <SectionTitle>Premiums</SectionTitle>
          <Card style={{ padding: 0 }}>
            {premiums.map((p, i) => (
              <View key={p.show_id} style={[s.premRow, i < premiums.length - 1 && s.rowLine]}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.sm }}>
                  <Text style={s.premShow} numberOfLines={2}>{p.show_name}{allMode ? ` · ${fairNameOf(p.organization_id)}` : ''}</Text>
                  <Text style={s.premTotal}>{money(p.total)}</Text>
                </View>
                {p.added_money > 0 ? <Muted>{money(p.premiums)} premiums + {money(p.added_money)} added money</Muted> : null}
                {p.checks.length ? p.checks.map((c, j) => (
                  <Muted key={j}>Check {c.check_number ? `#${c.check_number} ` : ''}{money(c.amount)}{c.check_date ? ` · ${date(c.check_date)}` : ''}{c.payee ? ` · to ${c.payee}` : ''}</Muted>
                )) : <Muted>No check written yet.</Muted>}
              </View>
            ))}
          </Card>
        </>
      ) : null}

      {purchases.length ? (
        <>
          <SectionTitle>Premium sale purchases</SectionTitle>
          <Card style={{ padding: 0 }}>
            {purchases.map((p, i) => (
              <View key={`${p.organization_id}-${p.buyer_name}`} style={[s.premRow, i < purchases.length - 1 && s.rowLine]}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.sm }}>
                  <Text style={s.premShow} numberOfLines={2}>{p.buyer_name || 'Buyer'} · {p.lots} {p.lots === 1 ? 'lot' : 'lots'}</Text>
                  <Text style={s.premTotal}>{money(p.total_purchased)}</Text>
                </View>
                <Muted>{allMode ? `${fairNameOf(p.organization_id)} · ` : ''}{p.balance > 0 ? `${money(p.balance)} still owed` : 'Paid in full'}</Muted>
              </View>
            ))}
          </Card>
        </>
      ) : null}

      {!account.isLoading && !entries.length ? (
        <Empty icon="ribbon-outline" title="No entries yet" body="Find your fair's show and enter in a few taps."
          action={<Button title="Enter a show" icon="add" onPress={() => router.push('/enter')} />} />
      ) : null}

      {notes.data?.notifications?.length ? (
        <>
          <SectionTitle action={<Text style={s.more} onPress={() => router.push('/notifications')}>See all</Text>}>Recent updates</SectionTitle>
          <Card style={{ padding: 0 }}>
            {notes.data.notifications.slice(0, 3).map((n, i, arr) => (
              <Row key={n.id} title={n.title} subtitle={`${n.body ? `${n.body} · ` : ''}${ago(n.created_date)}`}
                icon={n.read ? 'notifications-outline' : 'notifications'} onPress={() => router.push('/notifications')} last={i === arr.length - 1} />
            ))}
          </Card>
        </>
      ) : null}
    </Screen>
  );
}

const s = StyleSheet.create({
  hello: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  helloText: { fontSize: 26, fontFamily: fonts.heading, color: colors.navy, letterSpacing: -0.4 },
  bell: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.line },
  dot: { position: 'absolute', top: -2, right: -2, minWidth: 20, height: 20, borderRadius: 10, backgroundColor: colors.red, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  dotText: { color: '#fff', fontSize: 11, fontFamily: fonts.heading },
  cardTitle: { fontSize: 17, fontFamily: fonts.heading, color: colors.navy },
  inRing: { backgroundColor: colors.navy, borderColor: colors.navy },
  onDeck: { backgroundColor: colors.goldSoft, borderColor: colors.gold },
  upLabel: { fontSize: 12, fontFamily: fonts.heading, letterSpacing: 1 },
  upClass: { fontSize: 22, fontFamily: fonts.heading },
  more: { color: colors.navy, fontFamily: fonts.bold, fontSize: 14 },
  premRow: { padding: space.md, gap: 2 },
  rowLine: { borderBottomWidth: 0.5, borderBottomColor: colors.line },
  premShow: { flex: 1, fontSize: 16, fontFamily: fonts.bold, color: colors.navy },
  premTotal: { fontSize: 16, fontFamily: fonts.heading, color: colors.green },
  next: { borderRadius: 14, overflow: 'hidden', backgroundColor: colors.navy, shadowColor: colors.navy, shadowOpacity: 0.18, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 4 },
  nextBadge: { alignSelf: 'flex-start', backgroundColor: colors.brandGold, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4, marginBottom: 8 },
  nextBadgeText: { color: colors.navy, fontSize: 12, fontFamily: fonts.black, letterSpacing: 0.4 },
  nextFair: { color: '#fff', fontSize: 20, fontFamily: fonts.heading },
  nextSub: { color: '#C9D6EA', fontSize: 14, marginTop: 2 },
  stat: { flex: 1, padding: space.sm, borderRadius: radius.sm, backgroundColor: 'rgba(255,255,255,0.08)' },
  statNum: { color: '#fff', fontSize: 17, fontFamily: fonts.heading },
  statLabel: { color: '#C9D6EA', fontSize: 12 },
  nextBtn: { flex: 1, height: 46, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center' },
  nextBtnText: { fontSize: 15, fontFamily: fonts.black },
  todo: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md, paddingHorizontal: 14 },
  todoTitle: { fontSize: 15, fontFamily: fonts.heading, color: colors.navy },
});

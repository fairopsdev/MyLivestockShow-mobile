import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useMemo, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';

import { Button, Card, Empty, Loading, Muted, Notice, Screen, SectionTitle, Segmented } from '@/components/ui';
import { call, errorText } from '@/lib/api';
import { keys, useAccount, useFair } from '@/lib/data';
import { entryTitle, money } from '@/lib/format';
import { computeTax, rateLabel, type TaxSnapshot } from '@/lib/salesTax';
import { colors } from '@/lib/theme';
import type { Entry } from '@/lib/types';
import { fonts } from '@/lib/fonts';

// Entries waiting to be sent, one show per checkout (as on the website).
export default function Cart() {
  const account = useAccount();
  const cart = (account.data?.entries || []).filter((e) => e.status === 'cart');
  const groups = useMemo(() => {
    const map = new Map<string, Entry[]>();
    for (const e of cart) map.set(e.show_id, [...(map.get(e.show_id) || []), e]);
    return [...map.values()];
  }, [cart]);

  if (account.isLoading) return <Loading />;
  return (
    <Screen refreshing={account.isRefetching} onRefresh={() => account.refetch()}>
      {!groups.length ? (
        <Empty icon="cart-outline" title="Your cart is empty" body="Entries you add go here until you check out."
          action={<Button title="Enter a show" icon="add" onPress={() => router.replace('/enter')} />} />
      ) : null}
      {groups.map((items) => <ShowCart key={items[0].show_id} items={items} />)}
    </Screen>
  );
}

type Merchant = { refund_policy?: string; pay?: { card: boolean; card_offered: boolean; at_check_in: boolean; test_mode?: boolean }; tax?: TaxSnapshot };
type ExTicket = { id: string; name: string; description: string; price: number; max_per_order: number | null; event_name: string; is_pass: boolean; tax?: TaxSnapshot };

function ShowCart({ items }: { items: Entry[] }) {
  const qc = useQueryClient();
  const orgId = items[0].organization_id;
  const fair = useFair(orgId);
  const show = fair.data?.shows.find((s) => s.id === items[0].show_id);
  // How the show takes payment and its sales tax, and exhibitor-only tickets
  // that can be paid with the entries (as on the website).
  const merchant = useQuery({
    queryKey: ['merchant', items[0].show_id],
    queryFn: () => call<Merchant>('entryCheckout', { action: 'merchant_info', show_id: items[0].show_id }),
  });
  const exTickets = useQuery({
    queryKey: ['exhibitor-tickets', orgId],
    queryFn: async () => (await call<{ types: ExTicket[] }>('entryCheckout', { action: 'tickets', organization_id: orgId })).types || [],
  });
  const [ticketQty, setTicketQty] = useState<Record<string, number>>({});
  const [agree, setAgree] = useState(false);
  const [method, setMethod] = useState<'card' | 'pay_at_check_in'>('card');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const total = items.reduce((s, e) => s + Number(e.total_fee ?? e.entry_fee ?? 0), 0);
  const ticketLines = (exTickets.data || []).filter((t) => (ticketQty[t.id] || 0) > 0).map((t) => ({ ...t, quantity: ticketQty[t.id] }));
  const ticketsTotal = ticketLines.reduce((n, t) => n + t.price * t.quantity, 0);
  // Sales tax: the show's on entry fees, each ticket type's on its tickets.
  const entryTax = computeTax([{ amount: total, tax: merchant.data?.tax }]);
  const ticketTax = computeTax(ticketLines.map((t) => ({ amount: t.price * t.quantity, tax: t.tax })));
  const taxRows = [...entryTax.taxes, ...ticketTax.taxes];
  const taxAdded = Math.round((entryTax.added + ticketTax.added) * 100) / 100;
  const grand = Math.round((total + ticketsTotal + taxAdded) * 100) / 100;
  const policy = (merchant.data?.refund_policy ?? show?.entry_refund_policy ?? '').trim();
  const card = merchant.data?.pay ? merchant.data.pay.card_offered : show?.entry_payment_online !== false;
  const atCheckIn = merchant.data?.pay ? merchant.data.pay.at_check_in : !!show?.entry_pay_at_check_in;
  // Exhibitor tickets are paid by card, so they rule out paying at check-in.
  const pay = ticketsTotal > 0 ? 'card' : card && atCheckIn ? method : card ? 'card' : 'pay_at_check_in';
  const setQty = (t: ExTicket, n: number) => setTicketQty((m) => ({ ...m, [t.id]: Math.max(0, Math.min(n, t.max_per_order || 20)) }));

  const refresh = () => Promise.all([
    qc.invalidateQueries({ queryKey: keys.account }),
    qc.invalidateQueries({ queryKey: keys.fair(items[0].organization_id) }),
  ]);

  const remove = async (e: Entry) => {
    try {
      await call('exhibitorPortal', { action: 'removeCartEntry', entry_id: e.id });
      await refresh();
    } catch (err) {
      Alert.alert('Could not remove it', errorText(err));
    }
  };

  const checkout = async () => {
    setError('');
    if (policy && !agree) return setError("Please agree to the show's entry rules and refund policy.");
    setBusy(true);
    try {
      const res = await call<{ url: string | null; session_id?: string; free?: boolean; pay_at_check_in?: boolean }>('entryCheckout', {
        action: 'create', entry_ids: items.map((e) => e.id), refund_policy_acknowledged: agree || !policy,
        payment_method: total + ticketsTotal > 0 ? pay : undefined,
        tickets: ticketLines.length ? ticketLines.map((t) => ({ ticket_type_id: t.id, quantity: t.quantity })) : undefined,
      });
      if (res.url) {
        await WebBrowser.openBrowserAsync(res.url, { dismissButtonStyle: 'done' });
        // Back from Stripe: confirm the payment (the fair's webhook does it too).
        if (res.session_id) {
          try {
            await call('entryCheckout', { action: 'confirm', session_id: res.session_id });
            Alert.alert('Paid', `Your entries are on their way to the show office.${ticketLines.length ? ' Your exhibitor tickets are in your account.' : ''}`);
            setTicketQty({});
          } catch {
            setError('Payment not finished. Tap Check out to try again.');
          }
        }
      } else {
        Alert.alert('Entries sent', res.free ? 'Your entries are on their way to the show office.' : 'Your entries are on their way. Pay at check-in.');
      }
      await refresh();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ gap: 8 }}>
      <SectionTitle>{items[0].show_name || show?.name || 'Show'}</SectionTitle>
      <Card style={{ padding: 0 }}>
        {items.map((e) => (
          <View key={e.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderBottomWidth: 0.5, borderBottomColor: colors.line }}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: fonts.bold, color: colors.navy, fontSize: 16 }}>{entryTitle(e)}</Text>
              <Muted>{[e.class_name, e.exhibitor_name].filter(Boolean).join(' · ')}{e.late_fee ? ' · late fee' : ''}</Muted>
            </View>
            <Text style={{ fontFamily: fonts.bold, color: colors.navy }}>{money(e.total_fee ?? e.entry_fee)}</Text>
            <Pressable onPress={() => remove(e)} hitSlop={10} accessibilityLabel="Remove from cart">
              <Ionicons name="close-circle" size={22} color={colors.faint} />
            </Pressable>
          </View>
        ))}
        {ticketsTotal > 0 ? <Sum k="Exhibitor tickets" v={money(ticketsTotal)} /> : null}
        {taxRows.map((t, i) => <Sum key={i} k={t.included ? `Includes ${rateLabel(t)}` : rateLabel(t)} v={money(t.amount)} />)}
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', padding: 14 }}>
          <Text style={{ fontFamily: fonts.heading, fontSize: 17, color: colors.navy }}>Total</Text>
          <Text style={{ fontFamily: fonts.heading, fontSize: 17, color: colors.navy }}>{money(grand)}</Text>
        </View>
      </Card>
      {exTickets.data?.length ? (
        <Card>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Ionicons name="ticket-outline" size={20} color={colors.navy} />
            <Text style={{ fontFamily: fonts.heading, color: colors.navy, fontSize: 16 }}>Exhibitor tickets</Text>
          </View>
          <Muted>Passes the fair sells to exhibitors. Add them here and pay with your entries.</Muted>
          {exTickets.data.map((t) => {
            const n = ticketQty[t.id] || 0;
            return (
              <View key={t.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 }}>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontFamily: fonts.bold, color: colors.navy }}>{t.name}</Text>
                  <Muted>{[t.price > 0 ? money(t.price) : 'Free', t.event_name, t.description].filter(Boolean).join(' · ')}</Muted>
                </View>
                <Pressable onPress={() => setQty(t, n - 1)} disabled={!n} hitSlop={8} accessibilityLabel={`One fewer ${t.name}`} style={{ opacity: n ? 1 : 0.35 }}>
                  <Ionicons name="remove-circle-outline" size={28} color={colors.navy} />
                </Pressable>
                <Text style={{ minWidth: 22, textAlign: 'center', fontFamily: fonts.heading, color: colors.navy }}>{n}</Text>
                <Pressable onPress={() => setQty(t, n + 1)} hitSlop={8} accessibilityLabel={`One more ${t.name}`}>
                  <Ionicons name="add-circle-outline" size={28} color={colors.navy} />
                </Pressable>
              </View>
            );
          })}
          {ticketsTotal > 0 && atCheckIn ? <Muted style={{ fontSize: 13 }}>Exhibitor tickets are paid by card. To pay at check-in, remove them; you can buy them later.</Muted> : null}
        </Card>
      ) : null}
      {total > 0 && card && atCheckIn && ticketsTotal === 0 ? (
        <Segmented value={method} onChange={setMethod} options={[{ value: 'card', label: 'Pay by card' }, { value: 'pay_at_check_in', label: 'Pay at check-in' }]} />
      ) : null}
      {policy ? (
        <Card>
          <Text style={{ fontFamily: fonts.heading, color: colors.navy }}>Entry rules and refund policy</Text>
          <Muted>{policy}</Muted>
          <Pressable onPress={() => setAgree(!agree)} style={{ flexDirection: 'row', gap: 10, alignItems: 'center', paddingVertical: 6 }}>
            <Ionicons name={agree ? 'checkbox' : 'square-outline'} size={24} color={colors.navy} />
            <Text style={{ flex: 1, color: colors.navy, fontFamily: fonts.bold }}>I agree to the show&apos;s entry rules and refund policy</Text>
          </Pressable>
        </Card>
      ) : null}
      {error ? <Notice tone="error">{error}</Notice> : null}
      {merchant.data?.pay?.test_mode ? <Notice tone="info">Test mode: use a Stripe test card. No real money moves.</Notice> : null}
      <Button title={grand > 0 && pay === 'card' ? `Check out · ${money(grand)}` : 'Send entries'} icon="lock-closed" onPress={checkout} loading={busy} />
      {grand > 0 && pay === 'card' ? <Muted style={{ textAlign: 'center' }}>Card payment opens securely in Stripe.</Muted> : null}
      {grand > 0 && pay === 'pay_at_check_in' && taxAdded > 0 ? <Muted style={{ textAlign: 'center' }}>Includes sales tax, paid at check-in.</Muted> : null}
    </View>
  );
}

function Sum({ k, v }: { k: string; v: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 14, paddingTop: 10 }}>
      <Muted>{k}</Muted>
      <Muted>{v}</Muted>
    </View>
  );
}

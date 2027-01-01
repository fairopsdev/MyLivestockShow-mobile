import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { LiveBadge } from '@/components/brand';
import { Button, Card, Muted, Notice } from '@/components/ui';
import { errorText } from '@/lib/api';
import { money } from '@/lib/format';
import { saleKeys, sendThanks, useMySale, type MyLot, type SaleNightFair } from '@/lib/sale';
import { colors, radius, space } from '@/lib/theme';
import { fonts } from '@/lib/fonts';

// Premium sale night for an exhibitor: what's selling now, how many lots until
// mine, and once sold, the buyer, add-ons and a thank-you to send them.
// Shows only while the family has lots in a sale that isn't finished.
export function SaleNight() {
  const q = useMySale();
  const fairs = (q.data?.fairs || []).filter((f) => f.state.status !== 'closed' || f.lots.some((l) => l.sold && !l.thanked));
  if (!fairs.length) return null;
  return <>{fairs.map((f) => <FairSale key={f.organization_id} fair={f} />)}</>;
}

function FairSale({ fair }: { fair: SaleNightFair }) {
  const waiting = fair.lots.filter((l) => !l.sold).sort((a, b) => a.position - b.position);
  const sold = fair.lots.filter((l) => l.sold);
  const next = waiting[0];
  const live = fair.state.status === 'live';
  return (
    <View style={{ gap: space.md }}>
      {live || next ? (
        <View style={s.live} accessibilityLabel="Premium sale">
          <View style={{ height: 4, backgroundColor: colors.gold }} />
          <View style={{ padding: space.lg, gap: space.md }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
              {live ? <LiveBadge label="NOW SELLING" onDark /> : <Text style={s.kicker}>PREMIUM SALE</Text>}
              <Text style={s.sub}>{fair.fair_name}</Text>
            </View>
            {live && fair.current ? (
              <>
                <Text style={s.now}>Lot {fair.current.invoice_number} · {fair.current.seller_name}</Text>
                <View style={s.bar}><View style={[s.fill, { width: `${Math.min(100, Math.round((fair.current.position / Math.max(1, fair.state.total_lots)) * 100))}%` }]} /></View>
              </>
            ) : <Text style={s.now}>{fair.state.total_lots} lots in the sale</Text>}
            {next ? (
              <View style={s.mine}>
                <View style={{ alignItems: 'center' }}>
                  <Text style={s.mineLabel}>YOU’RE LOT</Text>
                  <Text style={s.mineNum}>{next.invoice_number}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.mineTitle}>{next.lots_away === null ? `Number ${next.position} in the sale order` : next.lots_away <= 0 ? 'You’re in the ring now' : `${next.lots_away} ${next.lots_away === 1 ? 'lot' : 'lots'} away`}</Text>
                  <Text style={s.mineSub}>{[next.animal, next.description].filter(Boolean).join(' · ')}{next.lots_away !== null && next.lots_away <= 3 && next.lots_away > 0 ? '. Head to the make-up pen.' : ''}</Text>
                </View>
              </View>
            ) : null}
            {next ? <Text style={s.hint}>Your phone gets an alert when you’re 2 lots away.</Text> : null}
          </View>
        </View>
      ) : null}
      {sold.map((l) => <SoldLot key={l.invoice_number} lot={l} />)}
    </View>
  );
}

function SoldLot({ lot }: { lot: MyLot }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('Thank you for buying my animal! The money is going toward next year’s project. I really appreciate your support.');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState('');
  const [err, setErr] = useState('');
  const buyer = lot.buyers.map((b) => b.name).join(' and ');
  const send = async () => {
    setBusy(true); setErr('');
    try {
      const r = await sendThanks(lot.entry_id, text.trim());
      setDone(`Thank-you sent to ${r.buyers} ${r.buyers === 1 ? 'buyer' : 'buyers'}. They’ll see it in the FairCentral app and by email.`);
      setOpen(false);
      qc.invalidateQueries({ queryKey: saleKeys.mine });
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card style={{ gap: space.md, borderTopColor: colors.green }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' }}>
        <View style={s.soldPill}><Text style={s.soldPillText}>SOLD · LOT {lot.invoice_number}</Text></View>
        <Muted style={{ fontSize: 13 }}>{[lot.animal, lot.description].filter(Boolean).join(' · ')}</Muted>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: space.sm }}>
        <View style={{ flex: 1 }}>
          <Muted style={{ fontSize: 13 }}>Bought by</Muted>
          <Text style={s.buyer}>{buyer}</Text>
        </View>
        <Text style={s.price}>{money(lot.amount)}</Text>
      </View>
      {lot.addons.length ? (
        <View style={s.addons}>
          {lot.addons.map((a, i) => (
            <View key={i} style={{ flexDirection: 'row' }}><Text style={s.addLabel}>Add-on · {a.name}</Text><Text style={s.addValue}>+{money(a.amount)}</Text></View>
          ))}
          <View style={[{ flexDirection: 'row', paddingTop: 6, borderTopWidth: 1, borderTopColor: colors.cardLine }]}><Text style={[s.addLabel, { fontFamily: fonts.heading }]}>Your total so far</Text><Text style={s.addValue}>{money(lot.amount + lot.addon_total)}</Text></View>
        </View>
      ) : null}
      {done ? <Notice tone="success">{done}</Notice> : null}
      {err ? <Notice tone="error">{err}</Notice> : null}
      {open ? (
        <View style={{ gap: space.sm }}>
          <Text style={s.label}>To {buyer}{lot.addons.length ? ' and your add-on buyers' : ''}</Text>
          <TextInput value={text} onChangeText={setText} multiline maxLength={1200} style={s.input} accessibilityLabel="Your thank-you message" />
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            <View style={{ flex: 2 }}><Button title="Send thank-you" loading={busy} disabled={text.trim().length < 2} onPress={send} /></View>
            <View style={{ flex: 1 }}><Button title="Cancel" variant="secondary" onPress={() => setOpen(false)} /></View>
          </View>
        </View>
      ) : !done ? (
        <Button title={lot.thanked ? 'Send another thank-you' : 'Send a thank-you'} variant={lot.thanked ? 'secondary' : 'primary'} onPress={() => setOpen(true)} />
      ) : null}
    </Card>
  );
}

const s = StyleSheet.create({
  live: { borderRadius: 14, overflow: 'hidden', backgroundColor: colors.navy },
  kicker: { color: colors.gold, fontSize: 12, fontFamily: fonts.black, letterSpacing: 0.6 },
  sub: { color: '#C9D6EA', fontSize: 13 },
  now: { color: '#fff', fontSize: 19, fontFamily: fonts.heading },
  bar: { height: 8, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.15)', overflow: 'hidden' },
  fill: { height: '100%', backgroundColor: colors.gold },
  mine: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: 10, backgroundColor: colors.gold },
  mineLabel: { color: colors.navy, fontSize: 11, fontFamily: fonts.black },
  mineNum: { color: colors.navy, fontSize: 28, fontFamily: fonts.heading, lineHeight: 30 },
  mineTitle: { color: colors.navy, fontSize: 15, fontFamily: fonts.heading },
  mineSub: { color: colors.navy, fontSize: 14 },
  hint: { color: '#E3EAF5', fontSize: 13 },
  soldPill: { backgroundColor: colors.green, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4 },
  soldPillText: { color: '#fff', fontSize: 12, fontFamily: fonts.black, letterSpacing: 0.4 },
  buyer: { fontSize: 17, fontFamily: fonts.heading, color: colors.navy },
  price: { fontSize: 24, fontFamily: fonts.heading, color: colors.navy },
  addons: { gap: 6, padding: space.md, borderRadius: radius.sm, backgroundColor: colors.bg },
  addLabel: { flex: 1, fontSize: 14, color: colors.text },
  addValue: { fontSize: 14, fontFamily: fonts.heading, color: colors.text },
  label: { fontSize: 13, fontFamily: fonts.black, color: colors.navy },
  input: { minHeight: 100, borderWidth: 1, borderColor: colors.cardLine, borderRadius: radius.sm, padding: space.md, fontSize: 15, color: colors.text, backgroundColor: '#fff', textAlignVertical: 'top' },
});

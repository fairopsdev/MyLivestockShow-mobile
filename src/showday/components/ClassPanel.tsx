import Ionicons from '@expo/vector-icons/Ionicons';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Badge, Button, Card, Empty, Loading, Muted, Notice, Row, SectionTitle, Segmented } from '@/showday/components/ui';
import { call, errorText } from '@/lib/api';
import { notify } from '@/showday/lib/confirm';
import { gateAction, keys, useRoster } from '@/showday/lib/data';
import { backNumber, ordinal } from '@/showday/lib/format';
import { colors, radius, space } from '@/showday/lib/theme';
import type { Roster, RosterEntry } from '@/showday/lib/types';

// One class, ready to work: tap entries in the order the judge places them,
// post, and (from the ring screen) go straight to the next class. The gate
// (check-in and scratches) is one tab away. Used on the ring screen and on
// the stand-alone class screen.
export type PostAndNext = { label: string; run: () => Promise<void> | void };

export function ClassPanel({ org, classId, postAndNext }: { org: string; classId: string; postAndNext?: PostAndNext }) {
  const q = useRoster(org, classId);
  const [tab, setTab] = useState<'placings' | 'gate'>('placings');
  const roster = q.data;
  if (q.error && !roster) return <Notice tone="error">{errorText(q.error)}</Notice>;
  if (!roster) return <Loading />;
  const inCount = roster.entries.filter((e) => e.checked_in).length;
  const outCount = roster.entries.filter((e) => e.scratched).length;
  return (
    <View style={{ gap: space.md }}>
      <Segmented value={tab} onChange={setTab} options={[
        { value: 'placings', label: `Placings${roster.progress.placed ? ` (${roster.progress.placed})` : ''}` },
        { value: 'gate', label: `Gate (${inCount} in${outCount ? `, ${outCount} out` : ''})` },
      ]} />
      {tab === 'placings'
        ? <Placings key={roster.class.id} org={org} roster={roster} postAndNext={postAndNext} />
        : <Gate org={org} roster={roster} />}
    </View>
  );
}

const label = (e: RosterEntry) => [backNumber(e.entry_number), e.exhibitor_name, e.animal_name].filter(Boolean).join(' · ');

type Draft = { order: string[]; ribbons: Record<string, string>; awards: Record<string, string> };

function fromRoster(r: Roster): Draft {
  const order = r.entries.filter((e) => e.placing && !e.scratched).sort((a, b) => (a.placing || 0) - (b.placing || 0)).map((e) => e.id);
  const ribbons: Record<string, string> = {};
  r.entries.forEach((e) => { if (e.ribbon_group) ribbons[e.id] = e.ribbon_group; });
  return { order, ribbons, awards: { ...r.awards } };
}

function Placings({ org, roster, postAndNext }: { org: string; roster: Roster; postAndNext?: PostAndNext }) {
  const qc = useQueryClient();
  const [draft, setDraft] = useState<Draft>(() => fromRoster(roster));
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState<'' | 'save' | 'post' | 'next'>('');
  // Fresh placings from another device replace these, unless this device has unsaved changes.
  const [seen, setSeen] = useState(roster);
  if (seen !== roster) {
    setSeen(roster);
    if (!dirty) setDraft(fromRoster(roster));
  }

  const danish = roster.class.judging_method === 'danish';
  const showing = roster.entries.filter((e) => !e.scratched);
  const byId = new Map(roster.entries.map((e) => [e.id, e]));
  const placed = draft.order.map((eid) => byId.get(eid)).filter((e): e is RosterEntry => !!e && !e.scratched);
  const waiting = showing.filter((e) => !draft.order.includes(e.id));
  const classAwards = roster.class.awards.filter((a) => a.type !== 'placing');

  const change = (fn: (d: Draft) => Draft) => {
    setDraft((d) => fn(d));
    setDirty(true);
  };
  const place = (eid: string) => change((d) => ({ ...d, order: [...d.order, eid] }));
  const unplace = (eid: string) => change((d) => ({ ...d, order: d.order.filter((x) => x !== eid) }));
  const move = (i: number, delta: number) => change((d) => {
    const next = [...d.order];
    const j = i + delta;
    if (j < 0 || j >= next.length) return d;
    [next[i], next[j]] = [next[j], next[i]];
    return { ...d, order: next };
  });
  const ribbon = (eid: string, rg: string) => change((d) => ({ ...d, ribbons: { ...d.ribbons, [eid]: d.ribbons[eid] === rg ? '' : rg } }));
  const award = (key: string, eid: string) => change((d) => ({ ...d, awards: { ...d.awards, [key]: d.awards[key] === eid ? '' : eid } }));

  // Save, or post (results go live). Posted results can be changed and
  // posted again, so posting doesn't ask "are you sure?".
  const save = async (publish: boolean, then?: PostAndNext) => {
    setBusy(then ? 'next' : publish ? 'post' : 'save');
    try {
      const placings = danish
        ? showing.map((e) => ({ entry_id: e.id, ribbon_group: draft.ribbons[e.id] || null }))
        : placed.map((e, i) => ({ entry_id: e.id, placing: i + 1 }));
      const next = await call<Roster>('showDay', { action: 'savePlacings', organization_id: org, class_id: roster.class.id, placings, awards: draft.awards, publish });
      qc.setQueryData(keys.roster(org, roster.class.id), next);
      qc.invalidateQueries({ queryKey: ['ring', org] });
      setDirty(false);
      setDraft(fromRoster(next));
      if (then) await then.run();
    } catch (e) {
      notify(publish ? 'Could not post results' : 'Could not save', errorText(e));
    } finally {
      setBusy('');
    }
  };

  const status = roster.progress.published && !dirty
    ? <Notice tone="success">Results are posted. Change anything and post again to update them.</Notice>
    : dirty ? <Notice tone="warn">Not saved yet.</Notice>
      : roster.progress.has_draft ? <Notice tone="info">Saved, not posted yet. Exhibitors can’t see these placings until you post them.</Notice> : null;

  if (!showing.length) {
    return (
      <>
        <Empty icon="people-outline" title="No one showing" body="Every entry in this class is scratched, or none were entered." />
        {postAndNext ? <Button title={postAndNext.label} icon="play-forward" variant="gold" onPress={() => postAndNext.run()} /> : null}
      </>
    );
  }

  return (
    <>
      {status}
      {danish ? (
        <>
          <SectionTitle>Ribbons (Danish system)</SectionTitle>
          {showing.map((e) => (
            <Card key={e.id}>
              <Text style={s.entry}>{label(e)}</Text>
              <Row>
                {(['blue', 'red', 'white'] as const).map((rg) => {
                  const on = draft.ribbons[e.id] === rg;
                  return (
                    <Pressable key={rg} onPress={() => ribbon(e.id, rg)} style={[s.ribbon, { borderColor: colors.ribbon[rg] }, on && { backgroundColor: colors.ribbon[rg] }]}
                      accessibilityRole="button" accessibilityState={{ selected: on }}>
                      <Text style={[s.ribbonText, on && { color: rg === 'white' ? colors.navy : '#fff' }]}>{rg[0].toUpperCase() + rg.slice(1)}</Text>
                    </Pressable>
                  );
                })}
              </Row>
            </Card>
          ))}
        </>
      ) : (
        <>
          <SectionTitle right={placed.length ? <Text style={s.link} onPress={() => change((d) => ({ ...d, order: [] }))}>Clear</Text> : null}>Placings</SectionTitle>
          {!placed.length ? <Card><Muted>Tap entries below in the order the judge places them: first tap is 1st.</Muted></Card> : null}
          {placed.map((e, i) => (
            <View key={e.id} style={[s.placedRow, i === 0 && { borderColor: colors.gold, borderWidth: 2 }]}>
              <Text style={s.place}>{ordinal(i + 1)}</Text>
              <Text style={[s.entry, { flex: 1 }]} numberOfLines={2}>{label(e)}</Text>
              <Pressable onPress={() => move(i, -1)} disabled={i === 0} hitSlop={8} style={s.iconBtn} accessibilityLabel="Move up"><Ionicons name="arrow-up" size={20} color={i === 0 ? colors.line : colors.navy} /></Pressable>
              <Pressable onPress={() => move(i, 1)} disabled={i === placed.length - 1} hitSlop={8} style={s.iconBtn} accessibilityLabel="Move down"><Ionicons name="arrow-down" size={20} color={i === placed.length - 1 ? colors.line : colors.navy} /></Pressable>
              <Pressable onPress={() => unplace(e.id)} hitSlop={8} style={s.iconBtn} accessibilityLabel="Remove placing"><Ionicons name="close" size={22} color={colors.red} /></Pressable>
            </View>
          ))}
          {waiting.length ? <SectionTitle>Tap to place next ({waiting.length})</SectionTitle> : null}
          <View style={s.grid}>
            {waiting.map((e) => (
              <Pressable key={e.id} onPress={() => place(e.id)} style={({ pressed }) => [s.tile, pressed && { opacity: 0.7 }]} accessibilityRole="button" accessibilityLabel={`Place ${label(e)} ${ordinal(placed.length + 1)}`}>
                <Text style={s.tileNum}>{backNumber(e.entry_number) || '—'}</Text>
                <Text style={s.tileName} numberOfLines={1}>{e.exhibitor_name}</Text>
                {e.animal_name ? <Text style={s.tileSub} numberOfLines={1}>{e.animal_name}</Text> : null}
              </Pressable>
            ))}
          </View>
        </>
      )}

      {classAwards.length ? <SectionTitle>Awards</SectionTitle> : null}
      {classAwards.map((a) => {
        const choices = danish ? showing : placed.length ? placed : showing;
        return (
          <Card key={a.key}>
            <Text style={s.awardTitle}>{a.label}</Text>
            <Row>
              {choices.slice(0, 12).map((e) => {
                const on = draft.awards[a.key] === e.id;
                return (
                  <Pressable key={e.id} onPress={() => award(a.key, e.id)} style={[s.chip, on && s.chipOn]} accessibilityRole="button" accessibilityState={{ selected: on }}>
                    <Text style={[s.chipText, on && { color: '#fff' }]} numberOfLines={1}>{backNumber(e.entry_number) || e.exhibitor_name}</Text>
                  </Pressable>
                );
              })}
            </Row>
          </Card>
        );
      })}

      {postAndNext ? (
        <View style={{ gap: space.sm, marginTop: space.sm }}>
          <Button title={postAndNext.label} icon="play-forward" variant="gold" onPress={() => save(true, postAndNext)} loading={busy === 'next'} disabled={!!busy} />
          <View style={s.actions}>
            <Button title="Save" icon="save-outline" variant="secondary" onPress={() => save(false)} loading={busy === 'save'} disabled={!!busy} style={{ flex: 1 }} />
            <Button title={roster.progress.published && !dirty ? 'Posted' : 'Post only'} icon="send" variant="secondary" onPress={() => save(true)} loading={busy === 'post'}
              disabled={!!busy || (roster.progress.published && !dirty)} style={{ flex: 1 }} />
          </View>
        </View>
      ) : (
        <View style={s.actions}>
          <Button title="Save" icon="save-outline" variant="secondary" onPress={() => save(false)} loading={busy === 'save'} disabled={!!busy} style={{ flex: 1 }} />
          <Button title={roster.progress.published && !dirty ? 'Posted' : 'Post results'} icon="send" variant="gold" onPress={() => save(true)} loading={busy === 'post'}
            disabled={!!busy || (roster.progress.published && !dirty)} style={{ flex: 1.4 }} />
        </View>
      )}
    </>
  );
}

const REASONS = ["Didn't show", 'Sick or injured', 'Exhibitor withdrew', 'Disqualified at check-in'];

function Gate({ org, roster }: { org: string; roster: Roster }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState('');
  const [scratching, setScratching] = useState<RosterEntry | null>(null);
  const [other, setOther] = useState('');
  const refresh = () => qc.invalidateQueries({ queryKey: keys.roster(org, roster.class.id) });

  const act = async (e: RosterEntry, action: string, extra: Record<string, unknown> = {}) => {
    setBusy(e.id);
    try {
      await gateAction(org, e.id, action, extra);
      await refresh();
    } catch (err) {
      notify('Could not update', errorText(err));
    } finally {
      setBusy('');
    }
  };

  const scratch = (reason: string) => {
    const e = scratching;
    setScratching(null);
    setOther('');
    if (e && reason.trim()) act(e, 'scratch', { reason: reason.trim() });
  };

  const inCount = roster.entries.filter((e) => e.checked_in).length;
  const outCount = roster.entries.filter((e) => e.scratched).length;

  return (
    <>
      <Muted>{inCount} checked in · {roster.entries.length - inCount - outCount} not yet · {outCount} scratched</Muted>
      {roster.entries.map((e) => (
        <Card key={e.id} style={e.scratched ? { opacity: 0.6 } : undefined}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Text style={[s.entry, { flex: 1 }, e.scratched && { textDecorationLine: 'line-through' }]} numberOfLines={2}>{label(e)}</Text>
            {e.scratched ? <Badge label="Scratched" fg={colors.red} bg={colors.redSoft} />
              : e.checked_in ? <Badge label="Checked in" fg={colors.green} bg={colors.greenSoft} />
                : <Badge label="Not checked in" fg={colors.muted} bg="#E4E8EF" />}
          </Row>
          {!e.scratched ? (
            <Row>
              {e.checked_in
                ? <Button small title="Undo check-in" variant="secondary" onPress={() => act(e, 'undo_check_in')} loading={busy === e.id} />
                : <Button small title="Check in" icon="checkmark" onPress={() => act(e, 'check_in')} loading={busy === e.id} />}
              <Button small title="Scratch" icon="close" variant="danger" onPress={() => setScratching(e)} disabled={busy === e.id} />
            </Row>
          ) : null}
        </Card>
      ))}

      <Modal visible={!!scratching} transparent animationType="fade" onRequestClose={() => setScratching(null)}>
        <Pressable style={s.backdrop} onPress={() => setScratching(null)}>
          <Pressable style={s.sheet} onPress={() => null}>
            <Text style={s.sheetTitle}>Scratch {scratching ? label(scratching) : ''}?</Text>
            <Muted>Choose why. The entry leaves this class; fair staff can see the reason.</Muted>
            {REASONS.map((r) => <Button key={r} title={r} variant="secondary" onPress={() => scratch(r)} />)}
            <TextInput value={other} onChangeText={setOther} placeholder="Other reason" placeholderTextColor={colors.faint} style={s.input} returnKeyType="done" onSubmitEditing={() => scratch(other)} />
            <Row>
              <Button title="Cancel" variant="ghost" onPress={() => setScratching(null)} style={{ flex: 1 }} />
              <Button title="Scratch" variant="danger" onPress={() => scratch(other)} disabled={!other.trim()} style={{ flex: 1 }} />
            </Row>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

const s = StyleSheet.create({
  entry: { fontSize: 17, fontWeight: '700', color: colors.navy },
  link: { color: colors.action, fontWeight: '800', fontSize: 15 },
  placedRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, backgroundColor: '#fff', borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, paddingVertical: space.sm, paddingHorizontal: space.md, minHeight: 60 },
  place: { width: 52, fontSize: 20, fontWeight: '800', color: colors.navy },
  iconBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  tile: { width: 150, flexGrow: 1, maxWidth: 220, minHeight: 92, backgroundColor: '#fff', borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, padding: space.md, gap: 2 },
  tileNum: { fontSize: 26, fontWeight: '800', color: colors.navy },
  tileName: { fontSize: 14, fontWeight: '700', color: colors.ink },
  tileSub: { fontSize: 13, color: colors.muted },
  ribbon: { minWidth: 90, minHeight: 46, borderRadius: radius.md, borderWidth: 2, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.md },
  ribbonText: { fontSize: 16, fontWeight: '800', color: colors.navy },
  awardTitle: { fontSize: 16, fontWeight: '800', color: colors.navy },
  chip: { minHeight: 42, paddingHorizontal: 14, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center', backgroundColor: '#fff' },
  chipOn: { backgroundColor: colors.navy, borderColor: colors.navy },
  chipText: { fontSize: 15, fontWeight: '800', color: colors.navy },
  actions: { flexDirection: 'row', gap: space.sm, marginTop: space.sm },
  backdrop: { flex: 1, backgroundColor: 'rgba(10,20,40,0.5)', justifyContent: 'center', alignItems: 'center', padding: space.lg },
  sheet: { width: '100%', maxWidth: 460, backgroundColor: '#fff', borderRadius: radius.lg, padding: space.xl, gap: space.sm },
  sheetTitle: { fontSize: 19, fontWeight: '800', color: colors.navy },
  input: { minHeight: 50, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, paddingHorizontal: space.md, fontSize: 16, color: colors.ink },
});

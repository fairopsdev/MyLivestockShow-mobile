import Ionicons from '@expo/vector-icons/Ionicons';
import { useQueryClient } from '@tanstack/react-query';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Switch, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ClassPanel, type PostAndNext } from '@/showday/components/ClassPanel';
import { Badge, Button, Empty, Field, Loading, Muted, Notice, Row, Screen } from '@/showday/components/ui';
import { errorText } from '@/lib/api';
import { confirm, notify } from '@/showday/lib/confirm';
import { keys, ringAction, setShowNotifications, useClasses, useRing } from '@/showday/lib/data';
import { useFair } from '@/showday/lib/fair';
import { ringStatus, since } from '@/showday/lib/format';
import { colors, radius, space } from '@/showday/lib/theme';
import type { QueueItem, Ring } from '@/showday/lib/types';

// One ring, all on one screen: the class list, the class being judged and its
// placings. Tap entries in placing order, then "Post & call next" posts the
// results and brings the next class into the ring in one tap. Tap any class
// in the list to look at or fix its placings without leaving the ring.
// Wide screens (tablet, laptop) show the list beside the placings; phones
// show the list as a strip of chips across the top.
export default function RingScreen() {
  const { id, show } = useLocalSearchParams<{ id: string; show?: string }>();
  const { fair } = useFair();
  const org = fair?.id;
  const qc = useQueryClient();
  const q = useRing(org, id);
  const { width } = useWindowDimensions();
  const wide = width >= 900;
  const [busy, setBusy] = useState('');
  const [picking, setPicking] = useState(false);
  // The class on screen. Unset = follow whatever is in the ring.
  const [picked, setPicked] = useState<string | null>(null);

  const ring = q.data;
  const showId = show || ring?.show_id;

  const act = async (action: string, extra: Record<string, unknown> = {}, label = action) => {
    if (!org || !id) return;
    setBusy(label);
    try {
      await ringAction(org, id, action, extra);
      await qc.invalidateQueries({ queryKey: keys.ring(org, id) });
      qc.invalidateQueries({ queryKey: keys.shows(org) });
    } catch (e) {
      notify('Could not update the ring', errorText(e));
    } finally {
      setBusy('');
    }
  };

  if (q.isLoading || !ring || !org) {
    return (
      <Screen>
        <Stack.Screen options={{ title: 'Ring' }} />
        {q.error ? <Notice tone="error">{errorText(q.error)}</Notice> : <Loading />}
      </Screen>
    );
  }

  const calling = ring.queue.find((i) => i.state === 'calling');
  const queued = ring.queue.filter((i) => i.state === 'queued');
  const next = queued[0];
  const inQueue = (cid: string | null) => !!cid && ring.queue.some((i) => i.class_id === cid);
  const selectedId = (picked && inQueue(picked) ? picked : null) || calling?.class_id || next?.class_id || ring.queue[ring.queue.length - 1]?.class_id || null;
  const selected = ring.queue.find((i) => i.class_id === selectedId);
  const isCalling = !!selected && selected.class_id === calling?.class_id;

  const call = (cid: string, label = cid) => act('start_class', { classId: cid }, label).then(() => setPicked(null));

  // Posting the class in the ring moves straight on to the next one.
  const postAndNext: PostAndNext | undefined = isCalling
    ? next
      ? { label: `Post & call next: ${next.class_name}`, run: () => call(next.class_id, 'next') }
      : { label: 'Post & finish class', run: () => act('complete_class', {}, 'finish').then(() => setPicked(null)) }
    : undefined;

  const pause = () => act(ring.status === 'paused' ? 'resume' : 'pause', {}, 'pause');
  const finish = async () => {
    if (!calling) return;
    const ok = await confirm('Finish this class?', `${calling.class_name} leaves the ring. You can still enter and post its placings.`, 'Finish class');
    if (ok) act('complete_class', {}, 'finish');
  };

  // Exhibitors' phone notifications for this show (in the ring, on deck, results).
  const notifyOn = ring.notifications !== false;
  const toggleNotify = async (on: boolean) => {
    if (!showId) return;
    if (!on) {
      const ok = await confirm('Turn off notifications?', 'Exhibitors in this show stop getting phone alerts when their class is in the ring, on deck, or has results posted. Nothing is sent later for what happens while they are off.', 'Turn off');
      if (!ok) return;
    }
    setBusy('notify');
    try {
      await setShowNotifications(org, showId, on);
      await qc.invalidateQueries({ queryKey: keys.ring(org, id!) });
      qc.invalidateQueries({ queryKey: keys.shows(org) });
    } catch (e) {
      notify('Could not change notifications', errorText(e));
    } finally {
      setBusy('');
    }
  };

  const header = (
    <>
      <RingHeader ring={ring} calling={calling} next={next} busy={busy} onPause={pause} onFinish={finish} onCallNext={() => next && call(next.class_id, 'next')} />
      <View style={[s.notifyRow, !notifyOn && s.notifyOff]}>
        <Ionicons name={notifyOn ? 'notifications' : 'notifications-off'} size={20} color={notifyOn ? colors.navy : colors.amber} />
        <View style={{ flex: 1 }}>
          <Text style={s.notifyTitle}>Exhibitor notifications</Text>
          <Text style={s.itemSub}>{notifyOn ? 'On: in the ring, on deck and results' : 'Off for this show'}</Text>
        </View>
        <Switch value={notifyOn} onValueChange={toggleNotify} disabled={busy === 'notify' || !showId}
          trackColor={{ true: colors.green, false: '#C9CFDA' }} accessibilityLabel="Exhibitor notifications" />
      </View>
    </>
  );

  const classHead = selected ? (
    <View style={s.classHead}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={s.classTitle} numberOfLines={2}>{selected.class_name}</Text>
        <Muted style={{ fontSize: 14 }} numberOfLines={1}>
          {[selected.division_name || selected.department_name, selected.entry_count != null ? `${selected.entry_count} entries` : ''].filter(Boolean).join(' · ')}
        </Muted>
      </View>
      {isCalling ? <Badge label="In the ring" fg="#fff" bg={colors.green} />
        : selected.state === 'done' ? <Badge label="Finished" fg={colors.muted} bg="#E4E8EF" />
          : <Button small title="Call to ring" icon="megaphone" onPress={() => call(selected.class_id, 'pick')} loading={busy === 'pick'} />}
    </View>
  ) : null;

  const panel = selected
    ? <View style={{ gap: space.md }}>{classHead}<ClassPanel key={selected.class_id} org={org} classId={selected.class_id} postAndNext={postAndNext} /></View>
    : <Empty icon="list-outline" title="No classes in this ring" body="Use “Add a class” to bring any class into this ring." />;

  const list = (
    <ClassList
      ring={ring}
      selectedId={selectedId}
      onSelect={(cid) => setPicked(cid)}
      onAdd={() => setPicking(true)}
      horizontal={!wide}
    />
  );

  return (
    <Screen wide refreshing={q.isRefetching} onRefresh={() => q.refetch()}>
      <Stack.Screen options={{ title: ring.name }} />
      {wide ? (
        <View style={s.columns}>
          <View style={s.side}>
            {header}
            {list}
            {ring.updated_by ? <Muted style={s.foot}>Last change by {ring.updated_by} · updates every 10 seconds</Muted> : null}
          </View>
          <View style={s.main}>{panel}</View>
        </View>
      ) : (
        <>
          {header}
          {list}
          {panel}
          {ring.updated_by ? <Muted style={s.foot}>Last change by {ring.updated_by} · updates every 10 seconds</Muted> : null}
        </>
      )}

      <ClassPicker
        visible={picking}
        org={org}
        showId={showId}
        onClose={() => setPicking(false)}
        onPick={(classId) => { setPicking(false); call(classId, 'pick'); }}
      />
    </Screen>
  );
}

function RingHeader({ ring, calling, next, busy, onPause, onFinish, onCallNext }: {
  ring: Ring; calling?: QueueItem; next?: QueueItem; busy: string; onPause: () => void; onFinish: () => void; onCallNext: () => void;
}) {
  const st = ringStatus(ring.status);
  return (
    <View style={[s.now, !calling && s.nowIdle]}>
      <Row style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={[s.nowLabel, !calling && { color: colors.muted }]} numberOfLines={1}>
          {calling ? `IN THE RING${calling.started_at ? ` · ${since(calling.started_at)}` : ''}` : 'NOTHING IN THE RING'}
        </Text>
        <Badge label={st.label} fg={st.fg} bg={st.bg} />
      </Row>
      {calling ? (
        <Row>
          <Button small title={ring.status === 'paused' ? 'Resume' : 'Pause'} icon={ring.status === 'paused' ? 'play' : 'pause'} variant="secondary"
            onPress={onPause} loading={busy === 'pause'} style={{ flex: 1 }} />
          <Button small title="Finish" icon="checkmark-done" variant="secondary" onPress={onFinish} loading={busy === 'finish'} style={{ flex: 1 }} />
        </Row>
      ) : next ? (
        <Button title={`Call ${next.class_name}`} icon="megaphone" onPress={onCallNext} loading={busy === 'next'} />
      ) : (
        <Muted>No classes waiting.</Muted>
      )}
    </View>
  );
}

// Every class in the ring in order: finished, in the ring, then waiting.
function ClassList({ ring, selectedId, onSelect, onAdd, horizontal }: {
  ring: Ring; selectedId: string | null; onSelect: (id: string) => void; onAdd: () => void; horizontal: boolean;
}) {
  const order = [...ring.queue.filter((i) => i.state === 'done'), ...ring.queue.filter((i) => i.state === 'calling'), ...ring.queue.filter((i) => i.state === 'queued')];
  let n = 0;
  const items = order.map((item) => {
    const on = item.class_id === selectedId;
    const pos = item.state === 'queued' ? ++n : 0;
    const icon = item.state === 'done'
      ? <Ionicons name={item.posted ? 'checkmark-circle' : 'ellipse-outline'} size={18} color={item.posted ? colors.green : on ? '#fff' : colors.amber} />
      : item.state === 'calling'
        ? <View style={[s.dot, { backgroundColor: on ? colors.gold : colors.green }]} />
        : <Text style={[s.pos, on && { color: '#fff' }]}>{pos === 1 ? 'Next' : pos}</Text>;
    const sub = item.state === 'done'
      ? (item.posted ? 'Posted' : item.placed ? 'Not posted' : 'No placings')
      : item.state === 'calling' ? 'In the ring' : item.entry_count != null ? `${item.entry_count} entries` : '';
    return (
      <Pressable key={item.class_id} onPress={() => onSelect(item.class_id)} accessibilityRole="button" accessibilityState={{ selected: on }}
        style={({ pressed }) => [horizontal ? s.chip : s.listRow, on && s.itemOn, item.state === 'calling' && !on && s.itemCalling, pressed && { opacity: 0.8 }]}>
        {icon}
        <View style={{ flexShrink: 1, minWidth: 0 }}>
          <Text style={[s.itemTitle, on && { color: '#fff' }]} numberOfLines={horizontal ? 1 : 2}>{item.class_name}</Text>
          {sub ? <Text style={[s.itemSub, on && { color: '#C9D4E8' }]} numberOfLines={1}>{sub}</Text> : null}
        </View>
      </Pressable>
    );
  });
  const add = (
    <Pressable onPress={onAdd} accessibilityRole="button" style={({ pressed }) => [horizontal ? s.chip : s.listRow, s.addItem, pressed && { opacity: 0.8 }]}>
      <Ionicons name="add" size={18} color={colors.action} />
      <Text style={[s.itemTitle, { color: colors.action }]}>Add a class</Text>
    </Pressable>
  );
  if (horizontal) {
    return (
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm, paddingVertical: 2 }}>
        {items}
        {add}
      </ScrollView>
    );
  }
  return <View style={{ gap: 6 }}>{items}{add}</View>;
}

function ClassPicker({ visible, org, showId, onClose, onPick }: { visible: boolean; org?: string; showId?: string; onClose: () => void; onPick: (id: string) => void }) {
  const insets = useSafeAreaInsets();
  const q = useClasses(org, showId, visible);
  const [search, setSearch] = useState('');
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const list = (q.data || []).filter((c) => words.every((w) => `${c.class_number ?? ''} ${c.name} ${c.division_name} ${c.department_name}`.toLowerCase().includes(w)));
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} presentationStyle="pageSheet">
      <View style={{ flex: 1, backgroundColor: colors.bg, paddingTop: insets.top + space.md }}>
        <View style={s.pickerHead}>
          <Text style={{ fontSize: 20, fontWeight: '800', color: colors.navy }}>Call a class</Text>
          <Text style={s.link} onPress={onClose}>Close</Text>
        </View>
        <View style={{ paddingHorizontal: space.lg }}>
          <Field label="Search" value={search} onChangeText={setSearch} placeholder="Class name or number" autoCorrect={false} />
        </View>
        <ScrollView contentContainerStyle={{ padding: space.lg, gap: 8, paddingBottom: insets.bottom + space.xxl }} keyboardShouldPersistTaps="handled">
          {q.isLoading ? <Loading /> : null}
          {!q.isLoading && !list.length ? <Empty icon="search" title="No classes match" /> : null}
          {list.slice(0, 150).map((c) => (
            <Pressable key={c.id} onPress={() => onPick(c.id)} style={({ pressed }) => [s.listRow, pressed && { opacity: 0.75 }]}>
              <View style={{ flex: 1 }}>
                <Text style={s.itemTitle}>{c.class_number != null ? `${c.class_number}. ` : ''}{c.name}</Text>
                <Muted style={{ fontSize: 13 }}>{[c.department_name, c.division_name].filter(Boolean).join(' · ')}</Muted>
              </View>
              <Ionicons name="megaphone" size={20} color={colors.action} />
            </Pressable>
          ))}
        </ScrollView>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: space.lg },
  side: { width: 320, gap: space.md },
  main: { flex: 1, minWidth: 0 },
  foot: { textAlign: 'center', fontSize: 13 },
  now: { backgroundColor: colors.navy, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.navy, padding: space.md, gap: space.sm },
  nowIdle: { backgroundColor: '#fff', borderColor: colors.line },
  nowLabel: { color: colors.gold, fontSize: 12, fontWeight: '800', letterSpacing: 1.1, flexShrink: 1 },
  classHead: { flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: '#fff', borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, padding: space.md },
  classTitle: { fontSize: 22, fontWeight: '800', color: colors.navy, letterSpacing: -0.3 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#fff', borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, paddingVertical: 8, paddingHorizontal: 12, minHeight: 52, maxWidth: 240 },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, backgroundColor: '#fff', borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, padding: space.sm, paddingHorizontal: space.md, minHeight: 52 },
  itemOn: { backgroundColor: colors.navy, borderColor: colors.navy },
  itemCalling: { borderColor: colors.green, borderWidth: 2 },
  addItem: { borderStyle: 'dashed', borderColor: colors.action, backgroundColor: 'transparent' },
  itemTitle: { fontSize: 15, fontWeight: '800', color: colors.navy },
  itemSub: { fontSize: 12, color: colors.muted },
  pos: { minWidth: 30, fontSize: 12, fontWeight: '800', color: colors.muted },
  dot: { width: 12, height: 12, borderRadius: 6 },
  link: { color: colors.action, fontWeight: '800', fontSize: 15 },
  notifyRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: '#fff', borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, paddingVertical: space.sm, paddingHorizontal: space.md, minHeight: 56 },
  notifyOff: { backgroundColor: colors.amberSoft, borderColor: colors.amber },
  notifyTitle: { fontSize: 15, fontWeight: '800', color: colors.navy },
  pickerHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: space.lg, paddingBottom: space.md },
});

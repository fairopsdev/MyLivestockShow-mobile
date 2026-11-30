import { useQueryClient } from '@tanstack/react-query';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { errorText } from '@/lib/api';
import { Badge, Button, Card, Empty, Field, Loading, Muted, Notice, Screen, Segmented, SectionTitle } from '@/showday/components/ui';
import { confirm, notify } from '@/showday/lib/confirm';
import { breakCall, useBreakLoad, useDepartments } from '@/showday/lib/data';
import { useFair } from '@/showday/lib/fair';
import { colors } from '@/showday/lib/theme';

// Class breaks for a show: break a department's classes by official weight, or
// place its entries by animal birth date. Every run is previewed first, can be
// undone from Runs, and the changes check shows what the settings would now move.
// Entry staff only (admins and staff; the server checks Entry access too).

type Tab = 'weight' | 'birthdate' | 'runs';
type WeightMode = 'number_of_classes' | 'target_class_size' | 'max_weight_spread';
type Preview = { method: 'weight' | 'birthdate'; settings: Record<string, unknown>; classes: any[]; pending: any[]; pendingLabel: string };

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const METHOD = { weight: 'Break by weight', birthdate: 'Placed by birth date', manual: 'Manual moves' } as Record<string, string>;
const when = (iso: string) => (iso ? new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '');

// One class per line: "Name, born from, born to" with dates as YYYY-MM-DD.
function parseBands(text: string) {
  const out: { name: string; born_from: string; born_to: string }[] = [];
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const parts = line.split(',').map((s) => s.trim());
    const from = parts[parts.length - 2];
    const to = parts[parts.length - 1];
    const name = parts.slice(0, -2).join(', ');
    if (parts.length < 3 || !name || !DATE.test(from || '') || !DATE.test(to || '')) {
      throw new Error(`Use "Name, born from, born to" with dates as YYYY-MM-DD: ${line}`);
    }
    out.push({ name, born_from: from, born_to: to });
  }
  if (!out.length) throw new Error('Add at least one class date range.');
  return out;
}

export default function ClassBreaks() {
  const { showId } = useLocalSearchParams<{ showId: string }>();
  const { fair } = useFair();
  const org = fair?.id || '';
  const qc = useQueryClient();

  const depts = useDepartments(org, showId);
  const [picked, setPicked] = useState('');
  const deptId = picked || depts.data?.[0]?.id || '';
  const deptName = depts.data?.find((d) => d.id === deptId)?.name || '';
  const load = useBreakLoad(org, showId, deptId);

  const [tab, setTab] = useState<Tab>('weight');
  const [mode, setMode] = useState<WeightMode>('number_of_classes');
  const [value, setValue] = useState('');
  const [minSize, setMinSize] = useState('3');
  const [order, setOrder] = useState<'light_to_heavy' | 'heavy_to_light'>('light_to_heavy');
  const [bySex, setBySex] = useState<'no' | 'yes'>('no');
  const [byBreed, setByBreed] = useState<'no' | 'yes'>('no');
  const [asOf, setAsOf] = useState('');
  const [bands, setBands] = useState('');
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [changes, setChanges] = useState<any[] | null>(null);

  const reload = () => qc.invalidateQueries({ queryKey: ['showday', 'breaks'] });

  const run = async (name: string, fn: () => Promise<void>) => {
    setError('');
    setBusy(name);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : errorText(e));
    } finally {
      setBusy('');
    }
  };

  const previewWeight = () => run('preview', async () => {
    const n = Number(value);
    if (!(n > 0)) throw new Error('Enter a number greater than zero.');
    const settings = {
      mode, value: n, min_class_size: Number(minSize) || 3, order,
      group_by_sex: bySex === 'yes', group_by_breed: byBreed === 'yes',
      weight_source: 'official_only', naming: 'Class {n}',
    };
    const res = await breakCall(org, { action: 'preview_weight_break', show_id: showId, department_id: deptId, settings });
    setPreview({ method: 'weight', settings, classes: res.classes || [], pending: res.needs_weight || [], pendingLabel: 'without an official weight yet (left out)' });
  });

  const previewBirth = () => run('preview', async () => {
    if (!DATE.test(asOf)) throw new Error('Enter the age-as-of date as YYYY-MM-DD.');
    const parsed = parseBands(bands);
    const settings = { as_of_date: asOf, bands: parsed, group_by_sex: bySex === 'yes' };
    const res = await breakCall(org, { action: 'preview_birthdate_placement', show_id: showId, department_id: deptId, settings });
    setPreview({ method: 'birthdate', settings, classes: res.classes || [], pending: res.needs_review || [], pendingLabel: 'with no birth date that fits a class (left out)' });
  });

  const apply = async () => {
    if (!preview) return;
    const ok = await confirm('Apply this class break?', `${preview.classes.length} classes. Entries move into them now. You can undo the run from Runs.`, 'Apply');
    if (!ok) return;
    await run('apply', async () => {
      const res = await breakCall(org, {
        action: 'apply', show_id: showId, department_id: deptId, method: preview.method,
        settings: preview.settings, classes: preview.classes,
      });
      notify('Class break applied', `${res.moved} entries moved, ${res.created_classes} classes created.`);
      setPreview(null);
      reload();
    });
  };

  const undo = async (runId: string) => {
    const ok = await confirm('Undo this run?', 'Entries go back to where they were before it. Classes it created are removed if nothing is in them now.', 'Undo', true);
    if (!ok) return;
    await run('undo', async () => {
      const res = await breakCall(org, { action: 'undo', run_id: runId });
      notify('Run undone', `${res.restored} entries restored, ${res.deleted_classes} classes removed${res.skipped ? `, ${res.skipped} left alone because they were moved again later` : ''}.`);
      reload();
    });
  };

  const checkChanges = () => run('recalc', async () => {
    const res = await breakCall(org, { action: 'recalculate', show_id: showId, department_id: deptId });
    setChanges(res.changes || []);
  });

  if (!org) return <Loading />;

  return (
    <Screen refreshing={load.isRefetching} onRefresh={() => load.refetch()}>
      <Stack.Screen options={{ title: deptName ? `Class breaks · ${deptName}` : 'Class breaks' }} />
      {depts.isLoading ? <Loading /> : null}
      {depts.error ? <Notice tone="error">{errorText(depts.error)}</Notice> : null}
      {depts.data && !depts.data.length ? (
        <Empty icon="ribbon-outline" title="No departments" body="This show has no departments to break classes in yet." />
      ) : null}
      {depts.data && depts.data.length > 1 ? (
        <Segmented
          value={deptId}
          onChange={(v) => { setPicked(v); setPreview(null); setChanges(null); }}
          options={depts.data.map((d) => ({ value: d.id, label: d.name }))}
        />
      ) : null}

      {error ? <Notice tone="error">{error}</Notice> : null}
      {load.error ? <Notice tone="error">{errorText(load.error)}</Notice> : null}
      {load.isLoading ? <Loading /> : null}
      {load.data ? (
        <Card>
          <Muted>
            {load.data.counts.total} entries · {load.data.counts.weighed} weighed · {load.data.counts.with_birth_date} with a birth date · {load.data.classes.length} classes
          </Muted>
        </Card>
      ) : null}

      <Segmented<Tab>
        value={tab}
        onChange={setTab}
        options={[{ value: 'weight', label: 'By weight' }, { value: 'birthdate', label: 'By birth date' }, { value: 'runs', label: 'Runs & changes' }]}
      />

      {tab === 'weight' ? (
        <Card>
          <SectionTitle>Break by weight</SectionTitle>
          <Segmented<WeightMode>
            value={mode}
            onChange={setMode}
            options={[{ value: 'number_of_classes', label: 'Number of classes' }, { value: 'target_class_size', label: 'Class size' }, { value: 'max_weight_spread', label: 'Weight spread' }]}
          />
          <Field
            label={mode === 'number_of_classes' ? 'How many classes' : mode === 'target_class_size' ? 'Entries per class' : 'Most pounds in one class'}
            value={value}
            onChangeText={setValue}
            keyboardType="numeric"
          />
          <Field label="Smallest class allowed" value={minSize} onChangeText={setMinSize} keyboardType="numeric" />
          <Segmented
            value={order}
            onChange={setOrder}
            options={[{ value: 'light_to_heavy', label: 'Light to heavy' }, { value: 'heavy_to_light', label: 'Heavy to light' }]}
          />
          <Segmented
            value={bySex}
            onChange={setBySex}
            options={[{ value: 'no', label: 'Mix sexes' }, { value: 'yes', label: 'Split by sex' }]}
          />
          <Segmented
            value={byBreed}
            onChange={setByBreed}
            options={[{ value: 'no', label: 'Mix breeds' }, { value: 'yes', label: 'Split by breed' }]}
          />
          <Button title="Preview" variant="secondary" onPress={previewWeight} loading={busy === 'preview'} />
        </Card>
      ) : null}

      {tab === 'birthdate' ? (
        <Card>
          <SectionTitle>Place by birth date</SectionTitle>
          <Field label="Age as of (YYYY-MM-DD)" value={asOf} onChangeText={setAsOf} autoCapitalize="none" placeholder="2027-01-01" />
          <Field
            label="Classes, one per line: Name, born from, born to"
            value={bands}
            onChangeText={setBands}
            multiline
            autoCapitalize="none"
            placeholder={'Market Steers 2026, 2025-07-01, 2026-06-30'}
          />
          <Segmented
            value={bySex}
            onChange={setBySex}
            options={[{ value: 'no', label: 'Mix sexes' }, { value: 'yes', label: 'Split by sex' }]}
          />
          <Button title="Preview" variant="secondary" onPress={previewBirth} loading={busy === 'preview'} />
        </Card>
      ) : null}

      {tab !== 'runs' && preview ? (
        <Card>
          <SectionTitle>Preview · {preview.classes.length} {preview.classes.length === 1 ? 'class' : 'classes'}</SectionTitle>
          {preview.classes.map((c: any, i: number) => (
            <View key={c.key || i} style={{ gap: 2, paddingVertical: 6 }}>
              <Text style={{ fontWeight: '800', color: colors.navy, fontSize: 16 }}>{c.name}</Text>
              <Muted>
                {c.entries.length} {c.entries.length === 1 ? 'entry' : 'entries'} · {preview.method === 'weight' ? `${c.min_weight} to ${c.max_weight} lb` : `born ${c.born_from} to ${c.born_to}`}
              </Muted>
            </View>
          ))}
          {preview.pending.length ? <Notice tone="warn">{preview.pending.length} {preview.pendingLabel}.</Notice> : null}
          <Button title={`Apply to ${deptName || 'this department'}`} onPress={apply} loading={busy === 'apply'} />
          <Button title="Discard preview" variant="ghost" onPress={() => setPreview(null)} />
        </Card>
      ) : null}

      {tab === 'runs' ? (
        <>
          <Card>
            <SectionTitle>Runs</SectionTitle>
            {!load.data?.runs.length ? <Muted>No class breaks or manual moves yet.</Muted> : null}
            {(load.data?.runs || []).map((r: any) => (
              <View key={r.id} style={{ gap: 4, paddingVertical: 6 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <Text style={{ fontWeight: '800', color: colors.navy, flex: 1 }}>{METHOD[r.method] || r.method}</Text>
                  <Badge label={r.status === 'applied' ? 'Applied' : 'Undone'} fg={r.status === 'applied' ? colors.green : colors.muted} bg={r.status === 'applied' ? colors.greenSoft : colors.bg} />
                </View>
                <Muted>
                  {when(r.applied_at)}{r.applied_by ? ` · ${r.applied_by}` : ''} · {r.moved} moved{r.created_count ? ` · ${r.created_count} classes created` : ''}
                </Muted>
                {r.status === 'applied' ? <Button small variant="secondary" title="Undo this run" onPress={() => undo(r.id)} loading={busy === 'undo'} /> : null}
              </View>
            ))}
          </Card>

          <Card>
            <SectionTitle>Changes</SectionTitle>
            <Muted>Entries the latest break would now put in a different class, for example after a late weigh-in.</Muted>
            <Button small variant="secondary" title="Check for changes" onPress={checkChanges} loading={busy === 'recalc'} />
            {changes ? (
              changes.length ? changes.map((c: any) => (
                <View key={c.entry_id} style={{ gap: 2, paddingVertical: 6 }}>
                  <Text style={{ fontWeight: '800', color: colors.navy }}>
                    {c.entry_number ? `#${c.entry_number} ` : ''}{c.exhibitor_name}
                  </Text>
                  <Muted>{c.from_class_name || 'No class'} → {c.to_class_name}</Muted>
                </View>
              )) : <Muted>Nothing would change.</Muted>
            ) : null}
          </Card>
        </>
      ) : null}
    </Screen>
  );
}

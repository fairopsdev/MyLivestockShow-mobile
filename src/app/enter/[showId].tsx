import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, Switch, Text, View } from 'react-native';

import { Questions, missingAnswer, type Question } from '@/components/Questions';
import { Button, Card, ChoiceList, Field, Loading, Muted, Notice, Screen, SectionTitle, Segmented } from '@/components/ui';
import { call, errorText } from '@/lib/api';
import { keys } from '@/lib/data';
import { deptKind, KIND_LABEL, type Kind } from '@/lib/entryKind';
import { classForBirthDate, entryCatalog, isBirthDateDivision } from '@/lib/entryVisibility';
import { ageRange, groupSettings, placeExhibitor } from '@/lib/exhibitorGroups';
import { date, money } from '@/lib/format';
import { colors, radius } from '@/lib/theme';
import type { Animal, Exhibitor, Fair, Show } from '@/lib/types';
import { fonts } from '@/lib/fonts';

type Wizard = {
  fair: Fair; show: Show; exhibitors: (Exhibitor & { special_group?: string })[]; departments: any[]; divisions: any[]; classes: any[];
  animals: Animal[]; questions: Question[]; showmanship: { id: string; department_id: string; entry_fee: number }[];
  exhibitor_groups?: unknown;
};

type StepKey = 'exhibitor' | 'kind' | 'department' | 'division' | 'class' | 'details' | 'review';

const BLANK_ANIMAL = { name: '', breed: '', sex: '', ear_tag: '', birth_date: '' };
const BLANK_EXHIBITOR = { first_name: '', last_name: '', county: '', club: '', date_of_birth: '' };
const exName = (x?: { first_name?: string; last_name?: string }) => [x?.first_name, x?.last_name].filter(Boolean).join(' ');
const isDay = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v);

const KIND_UI: Record<Kind, { icon: 'paw' | 'color-palette'; blurb: string }> = {
  livestock: { icon: 'paw', blurb: 'Animals you raised or are showing.' },
  creative: { icon: 'color-palette', blurb: 'Projects and items you made, grew or photographed.' },
};

// Enter a show, the same steps as the website: who is showing, livestock or
// creative arts (when the show has both), department, division (skipped when
// the department has none), class (skipped when the animal's birth date picks
// it), the animal or the item, then review.
export default function NewEntry() {
  // ?kind=livestock | creative: opened from an "Enter livestock" / "Enter creative arts" button.
  const { showId, kind: kindParam } = useLocalSearchParams<{ showId: string; kind?: string }>();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: keys.wizard(showId),
    queryFn: () => call<Wizard>('exhibitorPortal', { action: 'wizard', show_id: showId }),
  });
  const w = q.data;
  const { divisions, classes } = useMemo(() => entryCatalog(w?.divisions || [], w?.classes || []), [w]);
  const departments = useMemo(() => w?.departments || [], [w]);

  const [step, setStep] = useState(0);
  const [exModePicked, setExMode] = useState<'existing' | 'new'>('existing');
  const [exhibitorPicked, setExhibitorId] = useState('');
  const [newEx, setNewEx] = useState(BLANK_EXHIBITOR);
  const [kind, setKind] = useState<Kind | ''>('');
  const [deptId, setDeptId] = useState('');
  const [divId, setDivId] = useState('');
  const [classId, setClassId] = useState('');
  const [anMode, setAnMode] = useState<'existing' | 'new'>('existing');
  const [animalId, setAnimalId] = useState('');
  const [animal, setAnimal] = useState(BLANK_ANIMAL);
  const [item, setItem] = useState('');
  // Per exhibitor, so picking someone else starts from their own saved group.
  const [groupDobBy, setGroupDobBy] = useState<Record<string, string>>({});
  const [specialBy, setSpecialBy] = useState<Record<string, string>>({});
  const [answers, setAnswers] = useState<Record<string, any>>({});
  const [smOptIn, setSmOptIn] = useState(false);
  const [smDob, setSmDob] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [added, setAdded] = useState<{ number: string; showmanship: boolean } | null>(null);

  // First-timers have no saved exhibitor yet; everyone else starts on their first one.
  const exMode = w && !w.exhibitors.length ? 'new' : exModePicked;
  const exhibitorId = exhibitorPicked || w?.exhibitors[0]?.id || '';
  const exKey = exMode === 'existing' ? exhibitorId : 'new';
  const groupDob = groupDobBy[exKey] || '';
  const setGroupDob = (v: string) => setGroupDobBy((m) => ({ ...m, [exKey]: v }));
  const special: string | undefined = specialBy[exKey];
  const setSpecial = (v: string) => setSpecialBy((m) => ({ ...m, [exKey]: v }));

  // Which kinds this show takes. With both, the exhibitor picks one first.
  const kindsOffered = useMemo(() => (['livestock', 'creative'] as Kind[]).filter((k) => departments.some((d) => deptKind(d) === k)), [departments]);
  const presetKind = kindsOffered.includes(kindParam as Kind) ? (kindParam as Kind) : '';
  const askKind = kindsOffered.length > 1 && !presetKind;
  const chosenKind: Kind | '' = presetKind || (askKind ? kind : kindsOffered[0] || '');
  const kindDepartments = chosenKind ? departments.filter((d) => deptKind(d) === chosenKind) : departments;

  if (q.isLoading) return <Loading label="Loading the show…" />;
  if (q.error || !w) return <Screen><Notice tone="error">{errorText(q.error)}</Notice></Screen>;

  const dept = departments.find((d) => d.id === deptId);
  // A department with no divisions of its own keeps its classes in a holder
  // division: there's nothing to pick, so that step is skipped.
  const deptDivisions = divisions.filter((d: any) => d.department_id === deptId);
  const noDivisions = !!deptId && deptDivisions.length > 0 && deptDivisions.every((d: any) => d.is_default);
  const effDivId = noDivisions ? deptDivisions[0].id : divId;
  const division = divisions.find((d: any) => d.id === effDivId);
  const kindNow: Kind = dept ? deptKind(dept) : chosenKind || 'livestock';
  const isAnimal = kindNow !== 'creative';
  const animalMode = w.animals.length ? anMode : 'new';
  const byBirth = isAnimal && isBirthDateDivision(division, classes);
  const birthDate = animalMode === 'existing' ? w.animals.find((a) => a.id === animalId)?.birth_date : animal.birth_date;
  const cls = byBirth ? classForBirthDate(classes, effDivId, birthDate) : classes.find((c: any) => c.id === classId);
  const fee = Number(cls?.entry_fee ?? division?.entry_fee ?? dept?.entry_fee ?? 0) || 0;
  const sm = w.showmanship.find((x) => x.department_id === deptId);
  const exhibitor = exMode === 'existing' ? w.exhibitors.find((x) => x.id === exhibitorId) : newEx;
  const exDob = exhibitor?.date_of_birth || '';
  const questions = w.questions.filter((x) => !x.department_id || x.department_id === deptId);
  // Divisions, with classes straight in the department offered as "Other classes".
  const divOptions = deptDivisions.map((d: any) => (d.is_default ? { ...d, name: 'Other classes' } : d))
    .sort((a: any, b: any) => Number(!!a.is_default) - Number(!!b.is_default));
  const classOptions = classes.filter((c: any) => c.division_id === effDivId);

  // Creative Arts age and special groups (when the show uses them).
  const groups = groupSettings(w.exhibitor_groups);
  const usesGroups = groups.enabled && kindNow === 'creative';
  const needsGroupDob = usesGroups && groups.age_groups.length > 0 && !exDob;
  const chosenSpecial = special ?? ((exhibitor as any)?.special_group || '');
  const placed = usesGroups ? placeExhibitor(w.show, groups, exDob || groupDob, chosenSpecial) : null;

  const stepKeys = (['exhibitor', askKind ? 'kind' : null, 'department', noDivisions ? null : 'division', byBirth ? null : 'class', 'details', 'review'] as (StepKey | null)[])
    .filter((k): k is StepKey => !!k);
  const LABEL: Record<StepKey, string> = { exhibitor: 'Exhibitor', kind: 'Type', department: 'Department', division: 'Division', class: 'Class', details: isAnimal ? 'Animal' : 'Item', review: 'Review' };
  const cur = stepKeys[Math.min(step, stepKeys.length - 1)];
  const last = step >= stepKeys.length - 1;

  const canNext = () => {
    if (cur === 'exhibitor') return exMode === 'existing' ? !!exhibitorId : !!(newEx.first_name.trim() && newEx.last_name.trim());
    if (cur === 'kind') return !!kind;
    if (cur === 'department') return !!deptId;
    if (cur === 'division') return !!effDivId;
    if (cur === 'class') return !!classId;
    if (cur === 'details') {
      if (!isAnimal) return !(needsGroupDob && !isDay(groupDob));
      if (!(animalMode === 'existing' ? animalId : animal.name.trim())) return false;
      if (byBirth && !cls) return false;
      return true;
    }
    return true;
  };

  const next = () => {
    setError('');
    if (cur === 'details') {
      const missing = missingAnswer(questions, answers);
      if (missing) return setError(missing);
      if (smOptIn && !exDob && !smDob) return setError("Enter the exhibitor's birth date for showmanship.");
    }
    setStep((s) => s + 1);
  };
  const back = () => setStep((s) => Math.max(0, s - 1));

  const pickKind = (k: Kind) => {
    if (k !== kind) { setKind(k); setDeptId(''); setDivId(''); setClassId(''); setSmOptIn(false); }
  };

  const addToCart = async () => {
    setError('');
    setBusy(true);
    try {
      const res = await call<{ entry_number?: string; entry?: { entry_number?: string }; exhibitor_id?: string; showmanship_entry?: unknown }>('createEntry', {
        source: 'exhibitor', show_id: showId, department_id: deptId, division_id: effDivId || undefined, class_id: cls?.id || undefined,
        exhibitor_id: exMode === 'existing' ? exhibitorId : undefined,
        new_exhibitor: exMode === 'new' ? newEx : undefined,
        animal_id: isAnimal && animalMode === 'existing' ? animalId : undefined,
        animal: isAnimal && animalMode === 'new' ? animal : undefined,
        showmanship_opt_in: smOptIn && sm ? true : undefined,
        date_of_birth: (smOptIn && !exDob ? smDob || undefined : undefined) || (needsGroupDob ? groupDob || undefined : undefined),
        special_group: usesGroups && groups.special_groups.length ? chosenSpecial : undefined,
        item_description: !isAnimal && item.trim() ? item.trim() : undefined,
        custom_fields: questions.length ? answers : undefined,
      });
      setAdded({ number: String(res.entry_number || res.entry?.entry_number || ''), showmanship: !!res.showmanship_entry });
      if (res.exhibitor_id) { setExMode('existing'); setExhibitorId(res.exhibitor_id); }
      qc.invalidateQueries({ queryKey: keys.account });
      qc.invalidateQueries({ queryKey: keys.wizard(showId) });
      qc.invalidateQueries({ queryKey: keys.fair(w.fair.id) });
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const another = () => {
    setAdded(null);
    setDeptId(''); setDivId(''); setClassId('');
    setAnimal(BLANK_ANIMAL); setAnimalId(''); setAnMode('existing'); setItem('');
    setSmOptIn(false); setSmDob(''); setAnswers({}); setError('');
    setStep(1); // keep the exhibitor; start again at the livestock / creative arts choice (or department)
  };

  if (added !== null) {
    return (
      <Screen>
        <Notice tone="success">Added to your cart{added.number ? ` as entry #${added.number}` : ''}.{added.showmanship ? ' The showmanship entry was added too.' : ''}</Notice>
        <Muted>Entries aren&apos;t sent to the show office until you check out.</Muted>
        <Button title="Add another entry" icon="add" variant="secondary" onPress={another} />
        <Button title="Go to cart" icon="cart" onPress={() => router.replace('/cart')} />
      </Screen>
    );
  }

  const smFee = smOptIn && sm ? Number(sm.entry_fee) || 0 : 0;
  const footer = (
    <>
      {error ? <Notice tone="error">{error}</Notice> : null}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {step > 0 ? <View style={{ flex: 1 }}><Button title="Back" variant="secondary" onPress={back} /></View> : null}
        <View style={{ flex: 2 }}>
          {!last
            ? <Button title="Next" onPress={next} disabled={!canNext()} />
            : <Button title={`Add to cart · ${money(fee + smFee)}`} icon="cart" onPress={addToCart} loading={busy} />}
        </View>
      </View>
    </>
  );

  return (
    <Screen footer={footer}>
      <View>
        <Text style={{ fontSize: 20, fontFamily: fonts.heading, color: colors.navy }}>{w.show.name}</Text>
        <Muted>{w.fair.name}{w.show.entry_close_date ? ` · Entries close ${date(w.show.entry_close_date)}` : ''}</Muted>
        {presetKind ? <Muted>{KIND_LABEL[presetKind]} entry</Muted> : null}
      </View>
      <Progress labels={stepKeys.map((k) => LABEL[k])} step={step} />

      {cur === 'exhibitor' ? (
        <>
          <SectionTitle>Who is showing?</SectionTitle>
          {w.exhibitors.length ? (
            <Segmented value={exMode} onChange={setExMode} options={[{ value: 'existing', label: 'Saved exhibitor' }, { value: 'new', label: 'Someone new' }]} />
          ) : null}
          {exMode === 'existing' ? (
            <ChoiceList items={w.exhibitors} selected={exhibitorId} onSelect={(x) => setExhibitorId(x.id)} keyOf={(x) => x.id}
              label={(x) => exName(x) || 'Exhibitor'} sub={(x) => [x.club, x.county].filter(Boolean).join(' · ') || undefined} />
          ) : (
            <Card>
              <Field label="First name" value={newEx.first_name} onChangeText={(v) => setNewEx({ ...newEx, first_name: v })} />
              <Field label="Last name" value={newEx.last_name} onChangeText={(v) => setNewEx({ ...newEx, last_name: v })} />
              <Field label="Birth date" value={newEx.date_of_birth} onChangeText={(v) => setNewEx({ ...newEx, date_of_birth: v })} placeholder="YYYY-MM-DD" keyboardType="numbers-and-punctuation" />
              <Field label="County" value={newEx.county} onChangeText={(v) => setNewEx({ ...newEx, county: v })} />
              <Field label="Club or chapter" value={newEx.club} onChangeText={(v) => setNewEx({ ...newEx, club: v })} />
            </Card>
          )}
        </>
      ) : null}

      {cur === 'kind' ? (
        <>
          <SectionTitle>What are you entering?</SectionTitle>
          {kindsOffered.map((k) => {
            const on = kind === k;
            const names = departments.filter((d) => deptKind(d) === k).map((d) => d.name);
            return (
              <Pressable key={k} onPress={() => pickKind(k)} accessibilityRole="radio" accessibilityState={{ checked: on }}
                style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start', padding: 14, borderRadius: radius.lg, borderWidth: 2, borderColor: on ? colors.navy : colors.line, backgroundColor: '#fff' }}>
                <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: k === 'creative' ? '#6D28D9' : colors.navy, alignItems: 'center', justifyContent: 'center' }}>
                  <Ionicons name={KIND_UI[k].icon} size={20} color="#fff" />
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={{ fontSize: 17, fontFamily: fonts.heading, color: colors.navy }}>{KIND_LABEL[k]}</Text>
                  <Muted>{KIND_UI[k].blurb}</Muted>
                  {names.length ? <Muted style={{ fontSize: 13 }}>{names.slice(0, 4).join(', ')}{names.length > 4 ? ` and ${names.length - 4} more` : ''}</Muted> : null}
                </View>
              </Pressable>
            );
          })}
        </>
      ) : null}

      {cur === 'department' ? (
        <>
          <SectionTitle>{chosenKind === 'creative' ? 'Creative arts department' : chosenKind === 'livestock' && kindsOffered.length > 1 ? 'Livestock department' : 'Department'}</SectionTitle>
          <ChoiceList items={kindDepartments} selected={deptId} keyOf={(d) => d.id} label={(d) => d.name}
            sub={(d) => (d.entry_fee ? `${money(d.entry_fee)} per entry` : undefined)}
            onSelect={(d) => { setDeptId(d.id); setDivId(''); setClassId(''); setSmOptIn(false); }} empty="This show has no departments open yet." />
        </>
      ) : null}

      {cur === 'division' ? (
        <>
          <SectionTitle>Division</SectionTitle>
          <ChoiceList items={divOptions} selected={divId} keyOf={(d: any) => d.id} label={(d: any) => d.name}
            sub={(d: any) => (isAnimal && isBirthDateDivision(d, classes) ? 'Class set by the animal’s birth date' : undefined)}
            onSelect={(d: any) => { setDivId(d.id); setClassId(''); }} empty="No divisions are open in this department." />
        </>
      ) : null}

      {cur === 'class' ? (
        <>
          <SectionTitle>Class</SectionTitle>
          <ChoiceList items={classOptions} selected={classId} keyOf={(c: any) => c.id}
            label={(c: any) => `${c.code ? `${c.code} — ` : ''}${c.name}`}
            sub={(c: any) => [c.entry_fee != null ? money(c.entry_fee) : '', c.description].filter(Boolean).join(' · ') || undefined}
            onSelect={(c: any) => setClassId(c.id)} empty="No classes are open here." />
        </>
      ) : null}

      {cur === 'details' ? (
        <>
          {isAnimal ? (
            <>
              <SectionTitle>Animal</SectionTitle>
              {w.animals.length ? (
                <Segmented value={animalMode} onChange={setAnMode} options={[{ value: 'existing', label: 'Saved animal' }, { value: 'new', label: 'New animal' }]} />
              ) : null}
              {animalMode === 'existing' ? (
                <ChoiceList items={w.animals} selected={animalId} keyOf={(a) => a.id} label={(a) => a.name || a.ear_tag || 'Animal'}
                  sub={(a) => [a.breed, a.sex, a.ear_tag ? `Tag ${a.ear_tag}` : '', a.birth_date ? `Born ${date(a.birth_date)}` : ''].filter(Boolean).join(' · ') || undefined}
                  onSelect={(a) => setAnimalId(a.id)} />
              ) : (
                <Card>
                  <Field label="Name" value={animal.name} onChangeText={(v) => setAnimal({ ...animal, name: v })} />
                  <Field label="Breed" value={animal.breed} onChangeText={(v) => setAnimal({ ...animal, breed: v })} />
                  <Field label="Sex" value={animal.sex} onChangeText={(v) => setAnimal({ ...animal, sex: v })} />
                  <Field label="Ear tag" value={animal.ear_tag} onChangeText={(v) => setAnimal({ ...animal, ear_tag: v })} autoCapitalize="characters" />
                  <Field label={`Birth date${byBirth ? ' *' : ''}`} value={animal.birth_date} onChangeText={(v) => setAnimal({ ...animal, birth_date: v })}
                    placeholder="YYYY-MM-DD" keyboardType="numbers-and-punctuation" />
                </Card>
              )}
              {byBirth ? (
                cls ? <Notice tone="info">Class: {cls.code ? `${cls.code} — ` : ''}{cls.name}</Notice>
                  : birthDate ? <Notice tone="warn">No class in this division matches that birth date. Contact the show office.</Notice>
                    : <Muted>The class is chosen from the animal&apos;s birth date.</Muted>
              ) : null}
            </>
          ) : (
            <>
              <SectionTitle>Your item</SectionTitle>
              <Card>
                <Field label="Describe your item (optional)" value={item} onChangeText={setItem} placeholder="e.g. Blue log-cabin quilt" maxLength={300} />
                <Muted style={{ fontSize: 13 }}>Printed on the entry tag so your item is easy to find.</Muted>
              </Card>
            </>
          )}
          {usesGroups ? (
            <Card>
              {needsGroupDob ? (
                <>
                  <Field label="Exhibitor's birth date *" value={groupDob} onChangeText={setGroupDob} placeholder="YYYY-MM-DD" keyboardType="numbers-and-punctuation" />
                  <Muted style={{ fontSize: 13 }}>This show groups creative arts entries by age. Saved to the exhibitor&apos;s profile.</Muted>
                </>
              ) : null}
              {groups.special_groups.length ? (
                <>
                  <Text style={{ fontFamily: fonts.heading, color: colors.navy }}>Is this exhibitor entering in a special group?</Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {['', ...groups.special_groups].map((g) => {
                      const on = chosenSpecial === g;
                      return (
                        <Pressable key={g || 'none'} onPress={() => setSpecial(g)} accessibilityRole="radio" accessibilityState={{ checked: on }}
                          style={{ paddingHorizontal: 14, paddingVertical: 8, borderRadius: radius.pill, borderWidth: 1, borderColor: on ? colors.navy : colors.line, backgroundColor: on ? colors.navy : '#fff' }}>
                          <Text style={{ fontFamily: fonts.bold, color: on ? '#fff' : colors.navy }}>{g || 'No'}</Text>
                        </Pressable>
                      );
                    })}
                  </View>
                  <Muted style={{ fontSize: 13 }}>Remembered for this exhibitor&apos;s next entry.</Muted>
                </>
              ) : null}
              {placed && (placed.age_group || placed.special_group || placed.age != null) ? (
                <Muted>
                  Entered as: <Text style={{ fontFamily: fonts.heading, color: colors.navy }}>{[placed.age_group, placed.special_group].filter(Boolean).join(' · ') || '—'}</Text>
                  {placed.age != null ? ` (age ${placed.age})` : ''}
                </Muted>
              ) : null}
              {placed && placed.age != null && !placed.age_group && groups.age_groups.length ? (
                <Notice tone="warn">No age group fits age {placed.age} ({groups.age_groups.map((g) => `${g.name} ${ageRange(g)}`).join(', ')}). The show office will sort it out.</Notice>
              ) : null}
            </Card>
          ) : null}
          {sm ? (
            <Card>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontFamily: fonts.heading, color: colors.navy }}>Also enter showmanship</Text>
                  <Muted>{money(sm.entry_fee)} · age group from the exhibitor&apos;s birth date</Muted>
                </View>
                <Switch value={smOptIn} onValueChange={setSmOptIn} trackColor={{ true: colors.navy, false: colors.line }} />
              </View>
              {smOptIn && !exDob ? (
                <Field label="Exhibitor's birth date" value={smDob} onChangeText={setSmDob} placeholder="YYYY-MM-DD" keyboardType="numbers-and-punctuation" />
              ) : null}
            </Card>
          ) : null}
          {questions.length ? (
            <>
              <SectionTitle>Questions from the show</SectionTitle>
              <Card>
                <Questions questions={questions} values={answers} organizationId={w.fair.id}
                  onChange={(k, v) => setAnswers((a) => ({ ...a, [k]: v }))} />
              </Card>
            </>
          ) : null}
        </>
      ) : null}

      {cur === 'review' ? (
        <>
          <SectionTitle>Review</SectionTitle>
          <Card>
            <Line k="Type" v={KIND_LABEL[kindNow]} />
            <Line k="Exhibitor" v={exName(exhibitor) || 'New exhibitor'} />
            <Line k="Department" v={dept?.name} />
            {!division?.is_default ? <Line k="Division" v={division?.name} /> : null}
            <Line k="Class" v={cls ? `${cls.code ? `${cls.code} — ` : ''}${cls.name}` : ''} />
            {isAnimal ? <Line k="Animal" v={animalMode === 'existing' ? w.animals.find((a) => a.id === animalId)?.name : animal.name} />
              : <Line k="Item" v={item.trim() || 'Not described'} />}
            {placed && (placed.age_group || placed.special_group) ? <Line k="Group" v={[placed.age_group, placed.special_group].filter(Boolean).join(' · ')} /> : null}
            {smOptIn && sm ? <Line k="Showmanship" v={money(sm.entry_fee)} /> : null}
            <Line k="Entry fee" v={money(fee)} />
          </Card>
          <Muted>Any late fee is added when the entry goes in your cart.</Muted>
        </>
      ) : null}
    </Screen>
  );
}

function Progress({ labels, step }: { labels: string[]; step: number }) {
  return (
    <View style={{ flexDirection: 'row', gap: 4 }}>
      {labels.map((s, i) => (
        <View key={s} style={{ flex: 1, gap: 4 }}>
          <View style={{ height: 4, borderRadius: 2, backgroundColor: i <= step ? colors.navy : colors.line }} />
          <Text style={{ fontSize: 10, fontFamily: fonts.bold, color: i === step ? colors.navy : colors.faint }} numberOfLines={1}>{s}</Text>
        </View>
      ))}
    </View>
  );
}

function Line({ k, v }: { k: string; v?: string | null }) {
  if (!v) return null;
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 4 }}>
      <Muted>{k}</Muted>
      <Text style={{ flex: 1, textAlign: 'right', fontFamily: fonts.bold, color: colors.navy }}>{v}</Text>
    </View>
  );
}

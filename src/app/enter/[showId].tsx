import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Pressable, Switch, Text, View } from 'react-native';

import { Questions, missingAnswer, type Question } from '@/components/Questions';
import { Button, Card, ChoiceList, Field, Loading, Muted, Notice, Screen } from '@/components/ui';
import { call, errorText } from '@/lib/api';
import { keys } from '@/lib/data';
import { deptKind, KIND_LABEL, type Kind } from '@/lib/entryKind';
import {
  atCap, checkEligibility, classFull, companionsOf, companionTag, entriesClosedFor, exhibitorClassFor, findDuplicate,
  groupCapMessage, isCompanion, isExhibitorDivision, lateVerdict, LIVE_ENTRY, matchingClass, ringFee, ringSettings,
  ringSiblings, speciesKey,
} from '@/lib/entryRules';
import { classForBirthDate, entryCatalog, isBirthDateDivision } from '@/lib/entryVisibility';
import { ageRange, groupSettings, placeExhibitor } from '@/lib/exhibitorGroups';
import { fonts } from '@/lib/fonts';
import { date, money } from '@/lib/format';
import { colors, radius } from '@/lib/theme';
import type { Fair } from '@/lib/types';

// The entry form, the same as the website's (pages/entry/exhibitor/EntryForm):
// one page that fills in as it goes. Who is entering (and any details or
// questions the fair needs about them); livestock or creative arts; the
// department; the animal, saved or new, with the details that department asks
// for; the division, or every ring it will show in, and each one's class;
// shows run alongside; showmanship-style divisions; more animals in the same
// place; extras; the show's questions. A running total and Add to cart stay
// at the bottom. The rules (eligibility, full classes, limits, late fees)
// come from lib/entryRules, copied from the website.

type Row = Record<string, any>;
type Wizard = {
  fair: Fair & { slug?: string }; show: Row; exhibitors: Row[]; departments: Row[]; divisions: any[]; classes: any[];
  animals: Row[]; questions: Question[]; showmanship: { id: string; department_id: string; entry_fee: number }[];
  exhibitor_groups?: unknown; show_entries?: Row[]; animal_fields?: Record<string, AnimalFieldDef[]>;
  animal_questions?: Question[]; exhibitor_questions?: Question[]; exhibitor_fields?: Row[]; account?: Row;
};
type AnimalFieldDef = { key: string; label: string; type: string; required?: boolean; editable?: boolean; options: string[]; fixed_options?: boolean };
type Extra = {
  id: string; name: string; price: number; per: 'animal' | 'exhibitor' | 'item'; required?: boolean; on_entry_form?: boolean;
  department_ids: string[]; division_ids: string[]; choices: string[]; allow_quantity?: boolean; max_quantity: number;
  remaining?: number | null; description?: string; pay_at_show?: boolean; fields?: { key: string; label: string; type: string; required?: boolean; options: string[] }[];
};
type ExtraPick = { on?: boolean; choice?: string; qty?: string; answers?: Record<string, string> };
type PlanItem = {
  division: Row; cls: Row | null; noClass: boolean; companion?: boolean; byExhibitor?: boolean; byWeight: boolean; ok: boolean; birth: boolean;
  ringClasses: Row[]; problem: string | null; full: boolean; fee: number; late: number; isLate: boolean; period: Row | null; age?: number | null;
};

const NEW = '__new';
const BLANK_EXHIBITOR = { first_name: '', last_name: '', county: '', club: '', date_of_birth: '' };
const IN_NEW_FORM = ['first_name', 'last_name', 'county', 'club', 'date_of_birth'];
const blank = (v: unknown) => v === undefined || v === null || String(v).trim() === '';
const isDay = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v);
const has = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);
const divsOf = (q: any): string[] => (Array.isArray(q?.division_ids) && q.division_ids.length ? q.division_ids : q?.division_id ? [q.division_id] : []);
const clsName = (c?: Row | null) => (c ? `${c.code ? `${c.code} — ` : ''}${c.name}` : '');
const missingQuestion = (x: Extra, answers?: Record<string, string>) => (x.fields || []).find((f) => f.required && !String(answers?.[f.key] || '').trim());

const KIND_UI: Record<Kind, { icon: 'paw' | 'color-palette'; blurb: string }> = {
  livestock: { icon: 'paw', blurb: 'Animals you raised or are showing.' },
  creative: { icon: 'color-palette', blurb: 'Projects and items you made, grew or photographed.' },
};

export default function NewEntry() {
  // ?kind=livestock | creative from an "Enter livestock" button; ?exhibitor=<id> to start with someone.
  const { showId, kind: kindParam, exhibitor: exhibitorParam } = useLocalSearchParams<{ showId: string; kind?: string; exhibitor?: string }>();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: keys.wizard(showId), queryFn: () => call<Wizard>('exhibitorPortal', { action: 'wizard', show_id: showId }) });
  const extrasQ = useQuery({
    queryKey: ['show-extras', showId],
    queryFn: () => call<{ extras: Extra[]; purchases: Row[] }>('entryExtras', { action: 'list', show_id: showId }),
    enabled: !!showId,
  });
  const ageQ = useQuery({
    queryKey: ['account-age'],
    queryFn: () => call<{ status: string; teen?: { level: string; parent_name?: string; paused?: boolean } | null }>('accountAge', { action: 'status' }),
    staleTime: 5 * 60_000,
  });

  // ---- Form state
  const [exModePicked, setExMode] = useState<'existing' | 'new'>('existing');
  const [exhibitorPicked, setExhibitorPicked] = useState('');
  const [newEx, setNewEx] = useState(BLANK_EXHIBITOR);
  const [exFieldVals, setExFieldVals] = useState<Record<string, string>>({});
  const [exhibitorAnswers, setExhibitorAnswers] = useState<Record<string, any>>({});
  const [kindPick, setKindPick] = useState<Kind | ''>('');
  const [deptPicked, setDeptPicked] = useState('');
  const [animalPick, setAnimalPick] = useState('');
  const [details, setDetails] = useState<Record<string, string>>({});
  const [allAnimals, setAllAnimals] = useState(false);
  const [animalAnswers, setAnimalAnswers] = useState<Record<string, any>>({});
  const [picks, setPicks] = useState<Record<string, string>>({}); // division id -> class id ("" = worked out)
  const [exPicks, setExPicks] = useState<Record<string, boolean>>({});
  const [item, setItem] = useState('');
  const [groupDobBy, setGroupDobBy] = useState<Record<string, string>>({});
  const [specialBy, setSpecialBy] = useState<Record<string, string>>({});
  const [smOptIn, setSmOptIn] = useState(false);
  const [smDob, setSmDob] = useState('');
  const [answers, setAnswers] = useState<Record<string, any>>({});
  const [extraPick, setExtraPick] = useState<Record<string, ExtraPick>>({});
  const [moreAnimals, setMoreAnimals] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [added, setAdded] = useState<{ numbers: string[]; failed: string[]; showmanship?: boolean; animal?: string; waitlist?: boolean } | null>(null);

  if (q.isLoading) return <Loading label="Loading the show…" />;
  if (q.error || !q.data) return <Screen><Notice tone="error">{errorText(q.error)}</Notice></Screen>;
  const w = q.data;

  // A teen whose parent only lets them look: say so instead of a form that would be refused.
  const teen = ageQ.data?.status === 'teen' ? ageQ.data.teen : null;
  if (teen && (teen.level === 'view' || teen.paused)) {
    const who = teen.parent_name ? teen.parent_name.split(' ')[0] : 'Your parent';
    return (
      <Screen>
        <Notice tone="info">{teen.paused ? 'Your parent has paused your access for now.' : `${who} lets you see your entries and results. Ask them to enter shows or pay.`}</Notice>
        <Button title="Back" variant="secondary" onPress={() => router.back()} />
      </Screen>
    );
  }

  const show = w.show;
  const departments = w.departments || [];
  const { divisions, classes } = entryCatalog(w.divisions || [], w.classes || []) as unknown as { divisions: Row[]; classes: Row[] };
  const showEntries = w.show_entries || [];
  const exhibitors = w.exhibitors || [];
  const animals = w.animals || [];

  // ---- Who
  const exMode = !exhibitors.length ? 'new' : exModePicked;
  const exhibitorId = exhibitorPicked || exhibitors.find((x) => x.id === exhibitorParam)?.id || exhibitors[0]?.id || '';
  const selectedExhibitor: Row | undefined = exMode === 'existing' ? exhibitors.find((x) => x.id === exhibitorId) : newEx;
  const whoDone = exMode === 'existing' ? !!exhibitorId : !!(newEx.first_name.trim() && newEx.last_name.trim());
  const activeExhibitorId = exMode === 'existing' ? exhibitorId : '';
  const exKey = exMode === 'existing' ? exhibitorId : 'new';
  const exhibitorQuestionsAll = w.exhibitor_questions || [];
  const exhibitorQuestions = exhibitorQuestionsAll.filter((x: any) => !x.department_id && !divsOf(x).length);
  const acct = w.account || {};
  const acctMailing = [acct.address, [acct.city, acct.state].filter(Boolean).join(', '), acct.zip].filter(Boolean).join(' ').trim();
  const FROM_ACCOUNT: Record<string, string | undefined> = {
    email: acct.email, phone: acct.phone, guardian_phone: acct.phone, guardian_email: acct.email, address: acct.address,
    city: acct.city, state: acct.state, zip: acct.zip, county: acct.county, mailing_address: acctMailing,
  };
  const exValue = (k: string): string => {
    if (has(exFieldVals, k)) return exFieldVals[k];
    const own = exMode === 'existing' ? selectedExhibitor?.[k] : (newEx as Row)[k];
    return !blank(own) ? String(own) : FROM_ACCOUNT[k] || '';
  };
  const requiredExFields = (w.exhibitor_fields || []).filter((f) => f.required && f.type !== 'boolean');
  const exFieldsToAsk = requiredExFields.filter((f) => (exMode === 'new' ? !IN_NEW_FORM.includes(f.key) : blank(selectedExhibitor?.[f.key]) || has(exFieldVals, f.key)));
  const missingExField = whoDone ? requiredExFields.find((f) => blank(exValue(f.key))) : null;
  const exhibitorAnswersNow = { ...(exMode === 'existing' ? selectedExhibitor?.custom_fields || {} : {}), ...exhibitorAnswers };
  const pickExhibitor = (id: string, mode: 'existing' | 'new') => {
    setExMode(mode);
    if (id) setExhibitorPicked(id);
    setExFieldVals({}); setExhibitorAnswers({}); setMoreAnimals([]);
  };

  // ---- Livestock or creative arts, and the department
  const kindsOffered = (['livestock', 'creative'] as Kind[]).filter((k) => departments.some((d) => deptKind(d) === k));
  const kind: Kind | '' = kindsOffered.length === 1 ? kindsOffered[0] : kindPick || (kindsOffered.includes(kindParam as Kind) ? (kindParam as Kind) : '');
  const isAnimal = kind === 'livestock';
  const kindDepartments = departments.filter((d) => deptKind(d) === kind);
  const departmentId = kindDepartments.length === 1 ? kindDepartments[0].id : kindDepartments.some((d) => d.id === deptPicked) ? deptPicked : '';
  const dept = departments.find((d) => d.id === departmentId);
  const resetBelowDept = () => {
    setAnimalPick(''); setDetails({}); setAnimalAnswers({}); setAllAnimals(false); setPicks({}); setExPicks({});
    setSmOptIn(false); setMoreAnimals([]); setExtraPick({});
  };
  const pickKind = (k: Kind) => { if (k !== kind) { setKindPick(k); setDeptPicked(''); resetBelowDept(); } };
  const pickDept = (id: string) => { if (id !== departmentId) { setDeptPicked(id); resetBelowDept(); } };

  // ---- The animal
  const fields: AnimalFieldDef[] = w.animal_fields?.[departmentId] || [{ key: 'name', label: 'Animal name', type: 'text', required: true, editable: true, options: [] }];
  const pick = animalPick || (isAnimal && !animals.length ? NEW : '');
  const savedAnimal = pick && pick !== NEW ? animals.find((a) => a.id === pick) : undefined;
  const deptSpecies = speciesKey(dept?.species);
  const matchesDept = (a: Row) => !deptSpecies || speciesKey(a.species) === deptSpecies;
  const animalOptions = animals.filter((a) => allAnimals || matchesDept(a) || a.id === pick).sort((a, b) => Number(matchesDept(b)) - Number(matchesDept(a)));
  const hiddenAnimals = allAnimals ? 0 : animals.length - animalOptions.length;
  const pickAnimal = (v: string) => { setAnimalPick(v); setDetails({}); setAnimalAnswers({}); setMoreAnimals([]); };
  const animalQuestions = (w.animal_questions || []).filter((x: any) => !divsOf(x).length && (!x.department_id || x.department_id === departmentId));
  const animalAnswersNow = { ...(savedAnimal?.custom_fields || {}), ...animalAnswers };
  const animalNow: Row = { ...(savedAnimal || {}), ...Object.fromEntries(Object.entries(details).filter(([, v]) => !blank(v))) };
  const fieldState = (f: AnimalFieldDef) => {
    const had = savedAnimal ? savedAnimal[f.key] : undefined;
    const value = details[f.key] ?? had ?? '';
    const locked = !!savedAnimal && !blank(had) && !f.editable;
    const offList = !!f.fixed_options && !blank(value) && !f.options.includes(String(value));
    return { value: String(value ?? ''), locked, offList, missing: !!f.required && (blank(value) || (offList && !locked)) };
  };
  const missingField = isAnimal ? fields.find((f) => fieldState(f).missing) : undefined;
  const animalChosen = isAnimal && (!!savedAnimal || (pick === NEW && !blank(details.name)));
  const animalDone = animalChosen && !missingField;
  const animalLabel = animalNow.name || 'this animal';

  // ---- Where it goes: division(s) and class(es)
  const deptDivisions = divisions.filter((d) => d.department_id === departmentId);
  const noDivisions = deptDivisions.length > 0 && deptDivisions.every((d) => d.is_default);
  const divOptions = deptDivisions.filter((d) => !isCompanion(d) && !isExhibitorDivision(d))
    .map((d) => (d.is_default ? { ...d, name: 'Other classes' } : d)).sort((a, b) => Number(!!a.is_default) - Number(!!b.is_default));
  const companionDivs = isAnimal ? deptDivisions.filter((d) => isCompanion(d) && divOptions.some((m) => m.id === d.runs_with_division_id)) : [];
  const rings = ringSettings(dept);
  const multi = isAnimal && rings.enabled && divOptions.filter((d) => !d.is_default).length > 1;
  const picksNow: Record<string, string> = noDivisions && deptDivisions[0] ? { [deptDivisions[0].id]: picks[deptDivisions[0].id] || '' } : picks;
  const ownSiblings = ringSiblings(showEntries.filter((e) => e.exhibitor_id), { animalId: savedAnimal?.id || '', departmentId });
  const enteredIn = new Map(ownSiblings.map((e) => [e.division_id, e.entry_number]));

  const basePlan: PlanItem[] = [];
  {
    let firstCls: Row | null = null;
    let siblings: Row[] = [...ownSiblings];
    for (const d of [...divOptions, ...companionDivs].filter((x) => has(picksNow, x.id))) {
      if (isCompanion(d)) {
        const mainPlan = basePlan.find((x) => x.division.id === d.runs_with_division_id);
        const mainName = divOptions.find((m) => m.id === d.runs_with_division_id)?.name || 'the main show';
        const problem = enteredIn.has(d.id) ? `${animalLabel} is already entered here (#${enteredIn.get(d.id)}).`
          : !mainPlan && !enteredIn.has(d.runs_with_division_id) ? `Enter ${animalLabel} in ${mainName} too: ${companionTag(d)} is shown with it.`
            : mainPlan && !mainPlan.ok ? `${companionTag(d)} needs the ${mainName} entry above.` : null;
        const fee = Number(d.entry_fee ?? 0) || 0;
        if (!problem) siblings = [...siblings, { entry_fee: fee }];
        basePlan.push({ division: d, cls: null, noClass: true, companion: true, byWeight: false, ok: !problem, birth: false, ringClasses: [], problem, full: false, fee, late: 0, isLate: false, period: null });
        continue;
      }
      // Entered with no class: classes come later from the class break. In a
      // division whose classes are set by weight a class is optional.
      const byWeight = d.class_break_method === 'weight';
      const ringClasses = d.entry_without_class === true ? [] : classes.filter((c) => c.division_id === d.id);
      const picked = ringClasses.find((c) => c.id === picksNow[d.id]);
      const noClass = d.entry_without_class === true || (byWeight && !picked);
      const birth = !noClass && isAnimal && isBirthDateDivision(d as any, classes as any);
      const cls: Row | null = noClass ? null : birth
        ? (classForBirthDate(classes as any, d.id, animalNow.birth_date) as Row | undefined) || null
        : picked || (ringClasses.length === 1 ? ringClasses[0] : matchingClass(classes, d.id, firstCls));
      if (cls && !firstCls) firstCls = cls;
      const elig = cls ? checkEligibility({ cls, exhibitor: selectedExhibitor, animal: isAnimal ? animalNow : null }) : { ok: true, reasons: [] };
      const cap = activeExhibitorId ? groupCapMessage(dept, d, showEntries, activeExhibitorId) : null;
      const problem = enteredIn.has(d.id) ? `${animalLabel} is already entered here (#${enteredIn.get(d.id)}).`
        : birth && !animalNow.birth_date ? "Add the animal's birth date: this division places animals by it."
          : birth && !cls ? 'No class here takes animals born on that date. Contact the show office.'
            : noClass ? cap
              : !cls ? null
                : !isAnimal && activeExhibitorId && findDuplicate(showEntries, activeExhibitorId, cls.id, false, cls) ? 'This exhibitor already has an entry in this class.'
                  : activeExhibitorId && (cls.max_entries_per_exhibitor || 0) > 0 && atCap(cls, showEntries, activeExhibitorId, cls.id) ? `This class allows ${cls.max_entries_per_exhibitor} entr${cls.max_entries_per_exhibitor === 1 ? 'y' : 'ies'} per exhibitor.`
                    : cap || (!elig.ok ? elig.reasons.join(' ') : null);
      const full = !!cls && !problem && classFull(cls, showEntries, cls.id);
      const base = Number(cls?.entry_fee ?? d.entry_fee ?? dept?.entry_fee ?? 0) || 0;
      const ok = (!!cls || noClass) && !problem && !full;
      const fee = isAnimal ? ringFee(base, dept, siblings) : base;
      const late = cls ? lateVerdict(show, { cls, dept }) : { isLate: false, lateFee: 0, period: null };
      if (ok) siblings = [...siblings, { entry_fee: fee }];
      basePlan.push({ division: d, cls, noClass, byWeight, ok, birth, ringClasses, problem, full, fee, late: late.lateFee || 0, isLate: !!late.isLate, period: late.period });
    }
  }

  // Divisions entered by the exhibitor, not an animal (showmanship): the class from their age.
  const exhibitorDivs = deptDivisions.filter((d) => isExhibitorDivision(d) && !isCompanion(d));
  const exDob = String(exValue('date_of_birth') || '').slice(0, 10);
  const exEnteredIn = (divId: string) => (activeExhibitorId ? showEntries.find((e) => e.exhibitor_id === activeExhibitorId && e.division_id === divId && LIVE_ENTRY(e)) : undefined);
  const exPlan: PlanItem[] = exhibitorDivs.filter((d) => exPicks[d.id]).map((d) => {
    const p = exhibitorClassFor(classes, { division: d, birthDate: exDob, showStart: show?.start_date });
    const cls = p.cls;
    const twice = exEnteredIn(d.id);
    const problem = twice ? `${selectedExhibitor?.first_name || 'This exhibitor'} is already entered here (#${twice.entry_number}).` : !cls ? p.problem || 'No class here fits this exhibitor.' : null;
    const full = !!cls && !problem && classFull(cls, showEntries, cls.id);
    const late = cls ? lateVerdict(show, { cls, dept }) : { isLate: false, lateFee: 0, period: null };
    const fee = Number(cls?.entry_fee ?? d.entry_fee ?? dept?.entry_fee ?? 0) || 0;
    return { division: d, cls, age: p.age, noClass: false, byExhibitor: true, byWeight: false, ok: !!cls && !problem && !full, birth: false, ringClasses: [], problem, full, fee, late: late.lateFee || 0, isLate: !!late.isLate, period: late.period };
  });
  const exCompanions = deptDivisions.filter((d) => isCompanion(d) && exhibitorDivs.some((m) => m.id === d.runs_with_division_id));
  for (const c of exCompanions.filter((x) => exPicks[x.id])) {
    const mainItem = exPlan.find((x) => x.division.id === c.runs_with_division_id);
    const mainName = exhibitorDivs.find((m) => m.id === c.runs_with_division_id)?.name || 'the main showmanship';
    const twice = exEnteredIn(c.id);
    const problem = twice ? `${selectedExhibitor?.first_name || 'This exhibitor'} is already entered here (#${twice.entry_number}).`
      : !mainItem && !exEnteredIn(c.runs_with_division_id) ? `Enter ${mainName} too: ${companionTag(c)} is shown with it.`
        : mainItem && !mainItem.ok ? `${companionTag(c)} needs the ${mainName} entry above.` : null;
    exPlan.push({ division: c, cls: null, noClass: true, companion: true, byExhibitor: true, byWeight: false, ok: !problem, birth: false, ringClasses: [], problem, full: false, fee: Number(c.entry_fee ?? 0) || 0, late: 0, isLate: false, period: null });
  }
  const plan = [...(isAnimal && !animalChosen ? [] : basePlan), ...exPlan];
  const ready = plan.filter((p) => p.ok);
  const waitlistOnly = plan.length === 1 && plan[0].full;
  const placeDone = plan.length > 0 && plan.every((p) => (p.cls || p.noClass) && !p.problem) && (ready.length > 0 || waitlistOnly);
  const togglePick = (d: Row, on: boolean) => setPicks((m) => {
    if (!multi) return on ? { [d.id]: '' } : {};
    const n = { ...m };
    if (on) n[d.id] = '';
    else { delete n[d.id]; companionsOf(companionDivs, d.id).forEach((c) => { delete n[c.id]; }); }
    return n;
  });
  const setClass = (divId: string, classId: string) => setPicks((m) => ({ ...(noDivisions ? {} : m), [divId]: classId }));

  // ---- Creative arts groups, showmanship opt-in, questions
  const groups = groupSettings(w.exhibitor_groups);
  const usesGroups = groups.enabled && kind === 'creative';
  const exhibitorDob = selectedExhibitor?.date_of_birth || '';
  const groupDob = groupDobBy[exKey] || '';
  const needsGroupDob = usesGroups && groups.age_groups.length > 0 && !exhibitorDob;
  const chosenSpecial = specialBy[exKey] ?? (selectedExhibitor?.special_group || '');
  const placed = usesGroups ? placeExhibitor(show as any, groups, exhibitorDob || groupDob, chosenSpecial) : null;
  const smSetup = (w.showmanship || []).find((s) => s.department_id === departmentId);
  const questionsAll = (w.questions || []).filter((x) => !x.department_id || x.department_id === departmentId);
  const pickedDivIds = ready.map((p) => p.division.id);
  // Questions tied to a division are asked once it's picked; ones only for a
  // show run alongside are asked under its "Also enter" box.
  const forPicked = (x: any) => !divsOf(x).length || divsOf(x).some((id) => pickedDivIds.includes(id));
  const inDept = (x: any) => !x.department_id || x.department_id === departmentId;
  const companionIds = new Set([...companionDivs, ...exCompanions].map((c) => c.id));
  const onlyCompanion = (x: any) => divsOf(x).length > 0 && divsOf(x).every((id) => companionIds.has(id));
  const questions = questionsAll.filter((x) => forPicked(x) && !onlyCompanion(x));
  const laterExhibitorQs = exhibitorQuestionsAll.filter((x: any) => (x.department_id || divsOf(x).length) && inDept(x) && forPicked(x) && (!divsOf(x).length || pickedDivIds.length > 0) && !onlyCompanion(x));
  const laterAnimalQs = isAnimal ? (w.animal_questions || []).filter((x: any) => divsOf(x).length && forPicked(x) && inDept(x) && !onlyCompanion(x)) : [];
  const companionQs = (c: Row) => ({
    entry: questionsAll.filter((x) => onlyCompanion(x) && divsOf(x).includes(c.id)),
    animal: (w.animal_questions || []).filter((x) => inDept(x) && onlyCompanion(x) && divsOf(x).includes(c.id)),
    exhibitor: exhibitorQuestionsAll.filter((x) => inDept(x) && onlyCompanion(x) && divsOf(x).includes(c.id)),
  });
  const pickedCompanions = [...companionDivs, ...exCompanions].filter((c) => pickedDivIds.includes(c.id));
  const compEntryQs = pickedCompanions.flatMap((c) => companionQs(c).entry);
  const compAnimalQs = pickedCompanions.flatMap((c) => companionQs(c).animal);
  const compExhibitorQs = pickedCompanions.flatMap((c) => companionQs(c).exhibitor);

  // ---- More animals in the same place: other saved animals of this species,
  // same divisions and classes, each its own entry. Only complete ones.
  const animalPlan = ready.filter((p) => !p.byExhibitor);
  const moreCandidates = !isAnimal || !animalChosen || !animalPlan.length ? [] : animals.filter((a) => a.id !== savedAnimal?.id && matchesDept(a)).map((a) => {
    const field = fields.find((f) => f.required && blank(a[f.key]));
    const qMissing = missingAnswer([...animalQuestions, ...laterAnimalQs, ...compAnimalQs], a.custom_fields || {});
    const twice = showEntries.find((e) => e.animal_id === a.id && LIVE_ENTRY(e) && animalPlan.some((p) => p.division.id === e.division_id));
    const why = twice ? `already entered (#${twice.entry_number})`
      : field ? `needs its ${field.label.toLowerCase()}`
        : animalPlan.some((p) => p.birth) && !a.birth_date ? 'needs its birth date'
          : qMissing ? `needs an answer: ${qMissing}` : '';
    return { animal: a, why };
  });
  const moreChosen = moreCandidates.filter((c) => !c.why && moreAnimals.includes(c.animal.id)).map((c) => c.animal);

  // ---- Extras offered on the form (shavings, a stall, a T-shirt)
  const bought = extrasQ.data?.purchases || [];
  const formExtras = !departmentId || !ready.length ? [] : (extrasQ.data?.extras || []).filter((x) => {
    if (!(x.on_entry_form || x.required)) return false;
    if (x.department_ids.length && !x.department_ids.includes(departmentId)) return false;
    if (x.division_ids.length && !pickedDivIds.some((id) => x.division_ids.includes(id))) return false;
    if (x.per === 'item') return !(x.required && bought.some((r) => r.extra_id === x.id));
    if (x.per === 'exhibitor') return !(x.required && bought.some((r) => r.extra_id === x.id && r.exhibitor_id === activeExhibitorId));
    return !(savedAnimal && bought.some((r) => r.extra_id === x.id && r.animal_id === savedAnimal.id));
  });
  const extraOn = (x: Extra) => !!x.required || !!extraPick[x.id]?.on;
  const extraQty = (x: Extra) => (x.allow_quantity ? Math.max(1, Math.min(x.max_quantity, Number(extraPick[x.id]?.qty) || 1)) : 1);
  const extrasPicked = formExtras.filter(extraOn);
  // Extras paid at the show aren't part of what's paid now.
  const extrasFee = extrasPicked.filter((x) => !x.pay_at_show).reduce((s, x) => s + x.price * extraQty(x), 0);
  const extrasAtShow = extrasPicked.filter((x) => x.pay_at_show).reduce((s, x) => s + x.price * extraQty(x), 0);
  const extraProblem = extrasPicked.map((x) => {
    const unanswered = missingQuestion(x, extraPick[x.id]?.answers);
    return x.remaining === 0 ? `${x.name} is sold out. Contact the show office.`
      : x.choices.length && !extraPick[x.id]?.choice ? `Choose ${x.name}.`
        : unanswered ? `Fill in "${unanswered.label}" for ${x.name}.` : '';
  }).find(Boolean) || '';
  const setExtra = (x: Extra, patch: ExtraPick) => setExtraPick((m) => ({ ...m, [x.id]: { ...(m[x.id] || {}), ...patch } }));

  // ---- Totals and what's still needed
  const closed = !!show && (['entries_closed', 'in_progress', 'completed', 'cancelled'].includes(show.status) || entriesClosedFor(show));
  const smFee = smOptIn && smSetup ? Number(smSetup.entry_fee) || 0 : 0;
  const total = ready.reduce((s, p) => s + p.fee + p.late, 0) + smFee + extrasFee;
  const latePlan = ready.find((p) => p.isLate);
  const compMissing = missingAnswer(compEntryQs, answers) || missingAnswer(compAnimalQs, animalAnswersNow) || missingAnswer(compExhibitorQs, exhibitorAnswersNow);
  const needed = !whoDone ? 'Choose who is entering.'
    : !kind ? "Choose what you're entering."
      : !departmentId ? 'Choose a department.'
        : isAnimal && !animalChosen && !exPlan.length ? (exhibitorDivs.length ? `Choose or add the animal, or pick ${exhibitorDivs.map((d) => d.name).join(' or ')}.` : 'Choose or add the animal.')
          : isAnimal && animalChosen && missingField ? `Add the animal's ${missingField.label.toLowerCase()}.`
            : missingExField ? `Add the exhibitor's ${String(missingExField.label).toLowerCase()}.`
              : missingAnswer(exhibitorQuestions, exhibitorAnswersNow) ? `About the exhibitor: ${missingAnswer(exhibitorQuestions, exhibitorAnswersNow)}`
                : isAnimal && animalChosen && missingAnswer(animalQuestions, animalAnswersNow) ? `About the animal: ${missingAnswer(animalQuestions, animalAnswersNow)}`
                  : missingAnswer(laterExhibitorQs, exhibitorAnswersNow) ? `About the exhibitor: ${missingAnswer(laterExhibitorQs, exhibitorAnswersNow)}`
                    : missingAnswer(laterAnimalQs, animalAnswersNow) ? `About the animal: ${missingAnswer(laterAnimalQs, animalAnswersNow)}`
                      : compMissing ? `${pickedCompanions.map((c) => c.name).join(', ')}: ${compMissing}`
                        : !plan.length ? (multi ? 'Tick at least one ring.' : 'Choose a division.')
                          : plan.some((p) => !p.cls && !p.noClass && !p.problem) ? 'Choose a class.'
                            : plan.find((p) => p.problem)?.problem
                            || (needsGroupDob && !isDay(groupDob) ? "Enter the exhibitor's birth date." : '')
                            || (smOptIn && !exhibitorDob && !smDob ? "Enter the exhibitor's birth date for showmanship." : '')
                            || extraProblem
                            || missingAnswer(questions, answers) || '';

  // ---- Submit
  const animalDetails = () => Object.fromEntries(fields.filter((f) => !fieldState(f).locked && !blank(details[f.key])).map((f) => [f.key, details[f.key]]));
  const entryNumber = (res: any) => String(res?.entry_number || res?.entry?.entry_number || '');

  const addToCart = async () => {
    setError('');
    if (closed) return setError('Entries for this show are closed.');
    if (needed) return setError(needed);
    setBusy(true);
    const numbers: string[] = [];
    const failed: string[] = [];
    let exId = exMode === 'existing' ? exhibitorId : '';
    let animalId = savedAnimal?.id || '';
    let showmanship = false;
    try {
      const firstAnimalAt = ready.findIndex((x) => !x.byExhibitor);
      for (const [i, p] of ready.entries()) {
        const first = i === 0;
        const withAnimal = isAnimal && !p.byExhibitor;
        const payload: Row = {
          source: 'exhibitor', show_id: showId, department_id: departmentId, division_id: p.division.id,
          class_id: p.birth || p.noClass ? undefined : p.cls?.id,
          date_of_birth: p.byExhibitor && exDob ? exDob : undefined,
          exhibitor_id: exId || undefined,
          new_exhibitor: !exId ? newEx : undefined,
          custom_fields: questions.length || compEntryQs.length ? answers : undefined,
          animal_custom_fields: withAnimal && (animalQuestions.length || laterAnimalQs.length || compAnimalQs.length) ? animalAnswersNow : undefined,
          exhibitor_custom_fields: exhibitorQuestions.length || laterExhibitorQs.length || compExhibitorQs.length ? exhibitorAnswersNow : undefined,
          exhibitor_fields: requiredExFields.length ? Object.fromEntries(requiredExFields.map((f) => [f.key, exValue(f.key)]).filter(([, v]) => !blank(v))) : undefined,
          extras: extrasPicked.length ? extrasPicked.map((x) => ({ extra_id: x.id, choice: extraPick[x.id]?.choice || undefined, quantity: extraQty(x), answers: extraPick[x.id]?.answers || undefined })) : undefined,
        };
        if (withAnimal) {
          if (animalId) payload.animal_id = animalId;
          else payload.animal = { name: details.name, ...animalDetails() };
          if (i === firstAnimalAt) payload.animal_fields = animalDetails();
        } else if (!p.byExhibitor) {
          payload.item_description = item.trim() || undefined;
          if (usesGroups && groups.special_groups.length) payload.special_group = chosenSpecial;
          if (needsGroupDob) payload.date_of_birth = groupDob || undefined;
        }
        if (first && smOptIn && smSetup) {
          payload.showmanship_opt_in = true;
          if (!exhibitorDob) payload.date_of_birth = smDob || undefined;
        }
        try {
          const res = await call<any>('createEntry', payload);
          numbers.push(entryNumber(res));
          if (res?.extras_error) failed.push(`Extras: ${res.extras_error}`);
          exId = exId || res?.exhibitor_id || '';
          animalId = animalId || res?.entry?.animal_id || '';
          showmanship = showmanship || !!res?.showmanship_entry;
        } catch (e) {
          if (first) { setError(errorText(e)); return; }
          failed.push(`${p.division.name}: ${errorText(e)}`);
        }
      }
      // The other animals ticked under "More animals in the same place".
      for (const a of moreChosen) {
        if (!numbers.length) break;
        for (const p of animalPlan) {
          try {
            const res = await call<any>('createEntry', {
              source: 'exhibitor', show_id: showId, department_id: departmentId, division_id: p.division.id,
              class_id: p.birth || p.noClass || p.byWeight || !p.cls ? undefined : p.cls.id,
              exhibitor_id: exId || undefined, animal_id: a.id,
              custom_fields: questions.length || compEntryQs.length ? answers : undefined,
              animal_custom_fields: animalQuestions.length || laterAnimalQs.length || compAnimalQs.length ? a.custom_fields || {} : undefined,
              exhibitor_custom_fields: exhibitorQuestions.length || laterExhibitorQs.length || compExhibitorQs.length ? exhibitorAnswersNow : undefined,
            });
            numbers.push(entryNumber(res));
          } catch (e) {
            failed.push(`${a.name || 'Animal'}, ${p.division.name}: ${errorText(e)}`);
          }
        }
      }
      setAdded({ numbers: numbers.filter(Boolean), failed, showmanship, animal: isAnimal ? [animalLabel, ...moreChosen.map((a) => a.name || 'animal')].join(', ') : '' });
      if (exId) { setExMode('existing'); setExhibitorPicked(exId); }
      qc.invalidateQueries({ queryKey: keys.account });
      qc.invalidateQueries({ queryKey: keys.wizard(showId) });
      qc.invalidateQueries({ queryKey: keys.fair(w.fair.id) });
      qc.invalidateQueries({ queryKey: ['show-extras', showId] });
    } finally {
      setBusy(false);
    }
  };

  const joinWaitlist = async () => {
    setError('');
    setBusy(true);
    try {
      const name = `${selectedExhibitor?.first_name || ''} ${selectedExhibitor?.last_name || ''}`.trim();
      await call('exhibitorPortal', { action: 'joinWaitlist', show_id: showId, class_id: plan[0].cls?.id, name });
      setAdded({ waitlist: true, numbers: [], failed: [] });
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const enterAnother = () => {
    setAdded(null);
    setAnimalPick(''); setDetails({}); setAnimalAnswers({}); setPicks({}); setExPicks({});
    setAnswers({}); setSmOptIn(false); setSmDob(''); setItem(''); setError(''); setExtraPick({}); setMoreAnimals([]);
  };

  if (added) {
    return (
      <Screen>
        <Notice tone="success">
          {added.waitlist ? 'Added to the waitlist. We’ll let you know if a spot opens.'
            : added.numbers.length > 1 ? `${added.animal || 'Entries'} added to your cart: #${added.numbers.join(', #')}.`
              : `Added to your cart${added.numbers[0] ? ` as entry #${added.numbers[0]}` : ''}.`}
          {added.showmanship ? ' The showmanship entry was added too.' : ''}
        </Notice>
        {added.failed.length ? <Notice tone="error">Not added: {added.failed.join(' ')}</Notice> : null}
        {!added.waitlist ? <Muted>Entries aren&apos;t sent to the show office until you check out.</Muted> : null}
        <Button title={isAnimal ? 'Enter another animal' : 'Enter another'} icon="add" variant="secondary" onPress={enterAnother} />
        <Button title="Go to cart" icon="cart" onPress={() => router.replace('/cart')} />
      </Screen>
    );
  }

  // Section numbers, counting only the sections on screen.
  const showPlace = !!kind && !!departmentId && (!isAnimal || animalChosen || exhibitorDivs.length > 0);
  const showMore = placeDone && moreCandidates.length > 0;
  const showExtras = placeDone && formExtras.length > 0;
  const showLast = placeDone && !!(smSetup || questions.length || laterExhibitorQs.length || laterAnimalQs.length);
  const order = ['who', kindsOffered.length > 1 && 'kind', !!kind && 'dept', showPlace && 'place', showMore && 'more', showExtras && 'extras', showLast && 'last'].filter(Boolean);
  const num = (k: string) => order.indexOf(k) + 1;
  const entryCount = ready.length + animalPlan.length * moreChosen.length;
  const setAnswer = (set: (f: (a: Record<string, any>) => Record<string, any>) => void) => (k: string, v: any) => set((a) => ({ ...a, [k]: v }));

  const footer = closed ? null : (
    <View style={{ gap: 6 }}>
      {ready.length ? (
        <View style={{ gap: 2 }}>
          {ready.slice(0, 4).map((p) => (
            <Muted key={p.division.id} numberOfLines={1} style={{ fontSize: 13 }}>
              {noDivisions || p.division.is_default ? '' : `${p.division.name}${p.cls ? ' · ' : ''}`}{clsName(p.cls)}: {money(p.fee)}{p.late ? ` + ${money(p.late)} late` : ''}
            </Muted>
          ))}
          {ready.length > 4 ? <Muted style={{ fontSize: 13 }}>and {ready.length - 4} more</Muted> : null}
          {smFee > 0 ? <Muted style={{ fontSize: 13 }}>Showmanship: {money(smFee)}</Muted> : null}
          {extrasPicked.map((x) => (
            <Muted key={x.id} numberOfLines={1} style={{ fontSize: 13 }}>
              {x.name}{extraPick[x.id]?.choice ? ` (${extraPick[x.id]?.choice})` : ''}{extraQty(x) > 1 ? ` × ${extraQty(x)}` : ''}: {money(x.price * extraQty(x))}{x.pay_at_show ? ' at the show' : ''}
            </Muted>
          ))}
          {extrasAtShow > 0 ? <Muted style={{ fontSize: 12 }}>Paid at the show: {money(extrasAtShow)} (not in the total)</Muted> : null}
          {moreChosen.length ? <Muted numberOfLines={1} style={{ fontSize: 13 }}>Plus {moreChosen.map((a) => a.name || 'animal').join(', ')}: fees shown in the cart</Muted> : null}
          <Text style={{ fontFamily: fonts.heading, color: colors.navy, fontSize: 16 }}>Total {money(total)}</Text>
        </View>
      ) : <Muted style={{ fontSize: 13 }}>{needed || 'Fill in the form to see the total.'}</Muted>}
      {ready.length && needed ? <Text style={{ fontSize: 13, color: colors.red, fontFamily: fonts.bold }}>{needed}</Text> : null}
      {error ? <Notice tone="error">{error}</Notice> : null}
      {waitlistOnly
        ? <Button title="Join waitlist" icon="list" onPress={joinWaitlist} loading={busy} disabled={!!needed} />
        : <Button title={entryCount > 1 ? `Add ${entryCount} entries` : 'Add to cart'} icon="cart" onPress={addToCart} loading={busy} disabled={!!needed} />}
    </View>
  );

  return (
    <Screen footer={footer}>
      <View>
        <Text style={{ fontSize: 20, fontFamily: fonts.heading, color: colors.navy }}>{show?.name}</Text>
        <Muted>{w.fair.name}{show?.entry_close_date ? ` · Entries close ${date(show.entry_close_date)}` : ''}</Muted>
      </View>

      {closed ? <Notice tone="warn">Entries are closed for this show. Contact the show office if you need help.</Notice>
        : latePlan ? <Notice tone="warn">{latePlan.period?.name ? `${latePlan.period.name}: late` : 'You’re entering during the late'} entry period. Late fees are in the total below.</Notice> : null}

      <Section n={num('who')} title="Who's entering" done={whoDone}>
        {exMode === 'existing' ? (
          <>
            <ChoiceList items={exhibitors} selected={exhibitorId} keyOf={(x) => x.id} onSelect={(x) => pickExhibitor(x.id, 'existing')}
              label={(x) => `${[x.first_name, x.last_name].filter(Boolean).join(' ') || 'Exhibitor'}${x.access === 'leader' ? ' (student)' : x.access === 'club_manage' ? ' (club member)' : ''}`}
              sub={(x) => [x.club, x.county].filter(Boolean).join(' · ') || undefined} />
            <Button title="Add another exhibitor" icon="person-add" variant="secondary" small onPress={() => pickExhibitor('', 'new')} />
          </>
        ) : (
          <>
            <Field label="First name *" value={newEx.first_name} onChangeText={(v) => setNewEx({ ...newEx, first_name: v })} />
            <Field label="Last name *" value={newEx.last_name} onChangeText={(v) => setNewEx({ ...newEx, last_name: v })} />
            <Field label="County" value={newEx.county} onChangeText={(v) => setNewEx({ ...newEx, county: v })} />
            <Field label="Club" value={newEx.club} onChangeText={(v) => setNewEx({ ...newEx, club: v })} />
            <Field label="Date of birth" value={newEx.date_of_birth} onChangeText={(v) => setNewEx({ ...newEx, date_of_birth: v })} placeholder="YYYY-MM-DD" keyboardType="numbers-and-punctuation" />
            {exhibitors.length ? <Button title="Choose a saved exhibitor instead" variant="secondary" small onPress={() => pickExhibitor('', 'existing')} /> : null}
          </>
        )}
        {whoDone && exFieldsToAsk.length ? (
          <Box>
            <Label>{exMode === 'existing' ? `The show needs a few details for ${selectedExhibitor?.first_name || 'this exhibitor'}` : 'The show also needs'}</Label>
            {exFieldsToAsk.map((f) => (
              <Field key={f.key} label={`${f.label} *`} value={exValue(f.key)} onChangeText={(v) => setExFieldVals((m) => ({ ...m, [f.key]: v }))}
                placeholder={f.type === 'date' ? 'YYYY-MM-DD' : undefined} error={blank(exValue(f.key)) ? 'Needed to enter.' : undefined}
                keyboardType={f.key.includes('email') ? 'email-address' : f.key.includes('phone') ? 'phone-pad' : f.type === 'date' ? 'numbers-and-punctuation' : 'default'}
                autoCapitalize={f.key.includes('email') ? 'none' : 'sentences'} />
            ))}
            <Muted style={{ fontSize: 13 }}>For a young exhibitor you can use a parent&apos;s phone, email and address. Saved to the exhibitor&apos;s profile for next time.</Muted>
          </Box>
        ) : null}
        {whoDone && exhibitorQuestions.length ? (
          <Asked title="About the exhibitor" questions={exhibitorQuestions} values={exhibitorAnswersNow} orgId={w.fair.id} onChange={setAnswer(setExhibitorAnswers)} />
        ) : null}
      </Section>

      {kindsOffered.length > 1 ? (
        <Section n={num('kind')} title="What are you entering?" done={!!kind}>
          {kindsOffered.map((k) => {
            const on = kind === k;
            return (
              <Pressable key={k} onPress={() => pickKind(k)} accessibilityRole="radio" accessibilityState={{ checked: on }}
                style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start', padding: 14, borderRadius: radius.lg, borderWidth: 2, borderColor: on ? colors.brandBlue : colors.line, backgroundColor: on ? '#EEF4FB' : '#fff' }}>
                <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: colors.navy, alignItems: 'center', justifyContent: 'center' }}>
                  <Ionicons name={KIND_UI[k].icon} size={20} color="#fff" />
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={{ fontSize: 17, fontFamily: fonts.heading, color: colors.navy }}>{KIND_LABEL[k]}</Text>
                  <Muted>{KIND_UI[k].blurb}</Muted>
                </View>
              </Pressable>
            );
          })}
        </Section>
      ) : null}

      {kind ? (
        <Section n={num('dept')} title={isAnimal ? 'Your animal' : 'Department'} done={isAnimal ? !!departmentId && animalDone : !!departmentId}
          hint={isAnimal ? 'Pick a saved animal and its details fill in, or add a new one.' : undefined}>
          {kindDepartments.length > 1 ? (
            <>
              <Label>Department</Label>
              <ChoiceList items={kindDepartments} selected={departmentId} keyOf={(d) => d.id} label={(d) => d.name} onSelect={(d) => pickDept(d.id)} />
            </>
          ) : <Muted>Department: <Text style={{ fontFamily: fonts.bold, color: colors.navy }}>{dept?.name}</Text></Muted>}
          {isAnimal && departmentId ? (
            <>
              <Label>Animal</Label>
              <ChoiceList items={[...animalOptions, { id: NEW, name: '+ Add a new animal' }]} selected={pick} keyOf={(a) => a.id} onSelect={(a) => pickAnimal(a.id)}
                label={(a) => a.name || 'Unnamed animal'} sub={(a) => (a.id === NEW ? undefined : [a.species, a.ear_tag].filter(Boolean).join(' · ') || undefined)} />
              {hiddenAnimals > 0 ? (
                <Muted style={{ fontSize: 13 }}>
                  {animalOptions.length ? `Showing your ${dept?.species || ''} animals. ` : `None of your saved animals are ${dept?.species || 'this species'}. `}
                  <Text onPress={() => setAllAnimals(true)} style={{ color: colors.brandBlue, fontFamily: fonts.bold, textDecorationLine: 'underline' }}>Show all my animals ({hiddenAnimals} more)</Text>
                </Muted>
              ) : null}
              {savedAnimal && deptSpecies && !matchesDept(savedAnimal) ? (
                <Text style={{ fontSize: 13, color: colors.amber }}>
                  {savedAnimal.species ? `${savedAnimal.name || 'This animal'} is saved as ${savedAnimal.species}, not ${dept?.species}.` : `${savedAnimal.name || 'This animal'} has no species saved. Entering it here saves it as ${dept?.species}.`}
                </Text>
              ) : null}
              {pick ? (
                <Box>
                  {fields.map((f) => {
                    const st = fieldState(f);
                    return <AnimalField key={f.key} f={f} {...st} missing={st.missing && (!!savedAnimal || !blank(details.name))} onChange={(v) => setDetails((d) => ({ ...d, [f.key]: v }))} />;
                  })}
                  {savedAnimal ? <Muted style={{ fontSize: 13 }}>Details you fill in here are saved to {savedAnimal.name}.</Muted> : null}
                </Box>
              ) : null}
              {pick && animalQuestions.length ? (
                <Asked title="About the animal" questions={animalQuestions} values={animalAnswersNow} orgId={w.fair.id} onChange={setAnswer(setAnimalAnswers)} />
              ) : null}
            </>
          ) : null}
        </Section>
      ) : null}

      {showPlace ? (
        <Section n={num('place')} title={multi ? 'Rings' : noDivisions ? 'Class' : 'Division and class'} done={placeDone}
          hint={multi ? `Tick every ring ${animalLabel} will show in. Each ring is its own entry, judged on its own. ${animalLabel} is weighed once for all of them.` : undefined}>
          {!divOptions.length && !exhibitorDivs.length ? <Muted>This department has nothing open for online entry yet.</Muted> : null}
          {isAnimal && !animalChosen && divOptions.length ? <Muted>Choose or add the animal above to enter it in {divOptions.length === 1 ? divOptions[0].name : 'a division'}.</Muted> : null}
          {(!isAnimal || animalChosen) && !noDivisions ? divOptions.map((d) => {
            const on = has(picksNow, d.id);
            const p = plan.find((x) => x.division.id === d.id);
            const entered = enteredIn.get(d.id);
            return (
              <View key={d.id} style={[box, on && boxOn]}>
                <Tick kind={multi ? 'check' : 'radio'} on={on} disabled={!!entered} label={d.name}
                  right={entered ? `Already entered (#${entered})` : on && p?.ok ? money(p.fee + p.late) : undefined}
                  onPress={() => togglePick(d, multi ? !on : true)} />
                {on && p ? <RingDetail p={p} onClass={(id) => setClass(d.id, id)} /> : null}
                {on || entered ? companionsOf(companionDivs, d.id).map((c) => {
                  const cOn = has(picksNow, c.id);
                  const cp = plan.find((x) => x.division.id === c.id);
                  const cEntered = enteredIn.get(c.id);
                  const cq = companionQs(c);
                  return (
                    <View key={c.id} style={companionBox}>
                      <Tick kind="check" on={cOn} disabled={!!cEntered} label={`Also enter ${c.name}`}
                        sub="Judged at the same time, in the same class. Its own entry number, fee and placings."
                        right={cEntered ? `Already entered (#${cEntered})` : money(Number(c.entry_fee) || 0)}
                        onPress={() => setPicks((m) => { const x = { ...m }; if (!cOn) x[c.id] = ''; else delete x[c.id]; return x; })} />
                      {cOn && cp?.problem ? <Problem>{cp.problem}</Problem> : null}
                      {cOn && !cp?.problem && cq.animal.length ? <Asked title={`For ${c.name}: about the animal`} questions={cq.animal} values={animalAnswersNow} orgId={w.fair.id} onChange={setAnswer(setAnimalAnswers)} /> : null}
                      {cOn && !cp?.problem && cq.exhibitor.length ? <Asked title={`For ${c.name}: about the exhibitor`} questions={cq.exhibitor} values={exhibitorAnswersNow} orgId={w.fair.id} onChange={setAnswer(setExhibitorAnswers)} /> : null}
                      {cOn && !cp?.problem && cq.entry.length ? <Asked title={`For ${c.name}`} questions={cq.entry} values={answers} orgId={w.fair.id} onChange={setAnswer(setAnswers)} /> : null}
                    </View>
                  );
                }) : null}
              </View>
            );
          }) : null}
          {(!isAnimal || animalChosen) && noDivisions && plan[0] ? <RingDetail p={plan[0]} onClass={(id) => setClass(deptDivisions[0].id, id)} /> : null}
          {exhibitorDivs.length ? (
            <>
              <Label>Entered by the exhibitor <Text style={{ fontFamily: fonts.body, color: colors.muted }}>(no animal needed)</Text></Label>
              {exhibitorDivs.map((d) => {
                const on = !!exPicks[d.id];
                const p = exPlan.find((x) => x.division.id === d.id);
                return (
                  <View key={d.id} style={[box, on && boxOn]}>
                    <Tick kind="check" on={on} label={d.name} right={on && p?.ok ? money(p.fee + p.late) : undefined}
                      onPress={() => setExPicks((m) => {
                        const x: Record<string, boolean> = { ...m, [d.id]: !on };
                        if (on) exCompanions.filter((c) => c.runs_with_division_id === d.id).forEach((c) => { x[c.id] = false; });
                        return x;
                      })} />
                    {on && p ? (
                      <View style={{ gap: 8, paddingLeft: 32 }}>
                        {p.cls ? <Muted>Class from the exhibitor&apos;s age{p.age != null ? ` (${p.age})` : ''}: <Text style={{ fontFamily: fonts.bold, color: colors.navy }}>{clsName(p.cls)}</Text></Muted> : null}
                        {!exDob ? <Field label="Exhibitor's date of birth *" value={exFieldVals.date_of_birth || ''} onChangeText={(v) => setExFieldVals((m) => ({ ...m, date_of_birth: v }))} placeholder="YYYY-MM-DD" keyboardType="numbers-and-punctuation" /> : null}
                        {p.problem && exDob ? <Problem>{p.problem}</Problem> : null}
                        {p.full ? <Text style={{ color: colors.amber, fontSize: 14 }}>This class is full.</Text> : null}
                      </View>
                    ) : null}
                    {on || exEnteredIn(d.id) ? exCompanions.filter((c) => c.runs_with_division_id === d.id).map((c) => {
                      const cOn = !!exPicks[c.id];
                      const cp = exPlan.find((x) => x.division.id === c.id);
                      const cEntered = exEnteredIn(c.id);
                      const cq = companionQs(c);
                      return (
                        <View key={c.id} style={companionBox}>
                          <Tick kind="check" on={cOn} disabled={!!cEntered} label={`Also enter ${c.name}`}
                            sub="Judged at the same time, in the same age class. Its own entry number, fee and placings."
                            right={cEntered ? `Already entered (#${cEntered.entry_number})` : money(Number(c.entry_fee) || 0)}
                            onPress={() => setExPicks((m) => ({ ...m, [c.id]: !cOn }))} />
                          {cOn && cp?.problem ? <Problem>{cp.problem}</Problem> : null}
                          {cOn && !cp?.problem && cq.exhibitor.length ? <Asked title={`For ${c.name}: about the exhibitor`} questions={cq.exhibitor} values={exhibitorAnswersNow} orgId={w.fair.id} onChange={setAnswer(setExhibitorAnswers)} /> : null}
                          {cOn && !cp?.problem && cq.entry.length ? <Asked title={`For ${c.name}`} questions={cq.entry} values={answers} orgId={w.fair.id} onChange={setAnswer(setAnswers)} /> : null}
                        </View>
                      );
                    }) : null}
                  </View>
                );
              })}
            </>
          ) : null}
          {!isAnimal ? (
            <>
              <Field label="Describe your item (optional)" value={item} onChangeText={setItem} placeholder="e.g. Blue log-cabin quilt" maxLength={300} />
              <Muted style={{ fontSize: 13 }}>Printed on the entry tag so your item is easy to find.</Muted>
            </>
          ) : null}
          {usesGroups ? (
            <Box>
              {needsGroupDob ? <Field label="Exhibitor's date of birth *" value={groupDob} onChangeText={(v) => setGroupDobBy((m) => ({ ...m, [exKey]: v }))} placeholder="YYYY-MM-DD" keyboardType="numbers-and-punctuation" /> : null}
              {groups.special_groups.length ? (
                <>
                  <Label>Entering in a special group?</Label>
                  <Chips options={['', ...groups.special_groups]} value={chosenSpecial} labelOf={(g) => g || 'No'} onChange={(g) => setSpecialBy((m) => ({ ...m, [exKey]: g }))} />
                </>
              ) : null}
              {placed && (placed.age_group || placed.special_group) ? (
                <Muted>Entered as: <Text style={{ fontFamily: fonts.heading, color: colors.navy }}>{[placed.age_group, placed.special_group].filter(Boolean).join(' · ')}</Text></Muted>
              ) : null}
              {placed && placed.age != null && !placed.age_group && groups.age_groups.length ? (
                <Notice tone="warn">No age group fits age {placed.age} ({groups.age_groups.map((g) => `${g.name} ${ageRange(g)}`).join(', ')}). The show office will sort it out.</Notice>
              ) : null}
            </Box>
          ) : null}
        </Section>
      ) : null}

      {showMore ? (
        <Section n={num('more')} title="More animals in the same place" done hint="Optional. Each animal gets its own entry and fee.">
          <Muted>
            Enter other animals in {animalPlan.map((p) => (p.division.is_default || noDivisions ? p.cls?.name || 'the same class' : p.division.name)).join(', ')} too. Classes set by weight or birth date are worked out for each animal.
          </Muted>
          {moreCandidates.map(({ animal: a, why }) => (
            <View key={a.id} style={box}>
              <Tick kind="check" on={!why && moreAnimals.includes(a.id)} disabled={!!why} label={a.name || 'Unnamed animal'}
                sub={why ? `${why[0].toUpperCase()}${why.slice(1)}. Enter it on its own.` : [a.breed, a.tag_number || a.ear_tag].filter(Boolean).join(' · ') || undefined}
                onPress={() => setMoreAnimals((l) => (l.includes(a.id) ? l.filter((x) => x !== a.id) : [...l, a.id]))} />
            </View>
          ))}
        </Section>
      ) : null}

      {showExtras ? (
        <Section n={num('extras')} title="Extras" done={!extraProblem} hint="Things the show sells with entries.">
          {formExtras.map((x) => {
            const on = extraOn(x);
            const per = x.per === 'exhibitor' ? 'per exhibitor' : x.per === 'item' ? 'each' : 'per animal';
            return (
              <View key={x.id} style={[box, on && boxOn]}>
                <Tick kind="check" on={on} disabled={!!x.required || x.remaining === 0}
                  label={`${x.name}${x.required ? ' (required)' : ''}`}
                  sub={[`${money(x.price)} ${per}`, x.remaining != null ? (x.remaining === 0 ? 'Sold out' : `${x.remaining} left`) : '', x.description, x.pay_at_show ? 'Paid at the show, not online.' : ''].filter(Boolean).join(' · ')}
                  right={on ? money(x.price * extraQty(x)) : undefined}
                  onPress={() => setExtra(x, { on: !on })} />
                {on && (x.choices.length || x.allow_quantity || (x.fields || []).length) ? (
                  <View style={{ gap: 10, paddingLeft: 32 }}>
                    {x.choices.length ? <Chips options={x.choices} value={extraPick[x.id]?.choice || ''} onChange={(v) => setExtra(x, { choice: v })} /> : null}
                    {(x.fields || []).map((f) => {
                      const a = extraPick[x.id]?.answers || {};
                      const set = (v: string) => setExtra(x, { answers: { ...a, [f.key]: v } });
                      return f.type === 'select' ? (
                        <View key={f.key} style={{ gap: 6 }}>
                          <Label>{f.label}{f.required ? ' *' : ''}</Label>
                          <Chips options={f.options} value={a[f.key] || ''} onChange={set} />
                        </View>
                      ) : <Field key={f.key} label={`${f.label}${f.required ? ' *' : ''}`} value={a[f.key] || ''} onChangeText={set} maxLength={500} />;
                    })}
                    {x.allow_quantity ? (
                      <Field label={`How many (up to ${x.max_quantity})`} value={extraPick[x.id]?.qty ?? '1'} onChangeText={(v) => setExtra(x, { qty: v.replace(/\D/g, '') })} keyboardType="number-pad" />
                    ) : null}
                  </View>
                ) : null}
              </View>
            );
          })}
        </Section>
      ) : null}

      {showLast ? (
        <Section n={num('last')} title="A few more things"
          done={!missingAnswer(questions, answers) && !missingAnswer(laterExhibitorQs, exhibitorAnswersNow) && !missingAnswer(laterAnimalQs, animalAnswersNow) && !(smOptIn && !exhibitorDob && !smDob)}>
          {laterAnimalQs.length ? <Asked title="About the animal" questions={laterAnimalQs} values={animalAnswersNow} orgId={w.fair.id} onChange={setAnswer(setAnimalAnswers)} /> : null}
          {laterExhibitorQs.length ? <Asked title="About the exhibitor" questions={laterExhibitorQs} values={exhibitorAnswersNow} orgId={w.fair.id} onChange={setAnswer(setExhibitorAnswers)} /> : null}
          {smSetup ? (
            <Box>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <Text style={{ flex: 1, fontSize: 15, color: colors.navy, fontFamily: fonts.bold }}>
                  Also enter showmanship{Number(smSetup.entry_fee) > 0 ? ` (${money(smSetup.entry_fee)})` : ''}. The age group comes from the exhibitor&apos;s birth date.
                </Text>
                <Switch value={smOptIn} onValueChange={setSmOptIn} trackColor={{ true: colors.navy, false: colors.line }} />
              </View>
              {smOptIn && !exhibitorDob ? <Field label="Exhibitor's date of birth *" value={smDob} onChangeText={setSmDob} placeholder="YYYY-MM-DD" keyboardType="numbers-and-punctuation" /> : null}
            </Box>
          ) : null}
          {questions.length ? <Asked title="Questions from the show office" questions={questions} values={answers} orgId={w.fair.id} onChange={setAnswer(setAnswers)} /> : null}
        </Section>
      ) : null}
    </Screen>
  );
}

// ---- Pieces

const box = { borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, padding: 12, gap: 8, backgroundColor: '#fff' } as const;
const boxOn = { borderColor: colors.brandBlue, backgroundColor: '#F5F9FE' } as const;
const companionBox = { marginLeft: 24, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.cardLine, borderRadius: radius.md, padding: 10, gap: 8 } as const;

function Section({ n, title, done, hint, children }: { n: number; title: string; done?: boolean; hint?: string; children: ReactNode }) {
  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={{ width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: done ? colors.navy : colors.line }}>
          {done ? <Ionicons name="checkmark" size={16} color="#fff" /> : <Text style={{ fontFamily: fonts.bold, fontSize: 13, color: colors.muted }}>{n}</Text>}
        </View>
        <Text style={{ flex: 1, fontSize: 17, fontFamily: fonts.heading, color: colors.navy }}>{title}</Text>
      </View>
      {hint ? <Muted style={{ fontSize: 14 }}>{hint}</Muted> : null}
      <View style={{ gap: 12 }}>{children}</View>
    </Card>
  );
}

const Label = ({ children }: { children: ReactNode }) => <Text style={{ fontSize: 14, fontFamily: fonts.bold, color: colors.navy }}>{children}</Text>;
const Box = ({ children }: { children: ReactNode }) => (
  <View style={{ gap: 12, padding: 12, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.bg }}>{children}</View>
);

function Problem({ children }: { children: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', gap: 6, alignItems: 'flex-start' }}>
      <Ionicons name="alert-circle" size={16} color={colors.red} style={{ marginTop: 2 }} />
      <Text style={{ flex: 1, fontSize: 14, color: colors.red }}>{children}</Text>
    </View>
  );
}

function Tick({ kind, on, disabled, label, sub, right, onPress }: {
  kind: 'check' | 'radio'; on: boolean; disabled?: boolean; label: string; sub?: string; right?: string; onPress: () => void;
}) {
  const icon = kind === 'check' ? (on ? 'checkbox' : 'square-outline') : on ? 'radio-button-on' : 'radio-button-off';
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole={kind === 'check' ? 'checkbox' : 'radio'} accessibilityState={{ checked: on, disabled }}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 10, opacity: disabled ? 0.55 : 1 }}>
      <Ionicons name={icon} size={22} color={on ? colors.brandBlue : colors.faint} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ fontSize: 15, fontFamily: fonts.bold, color: colors.navy }}>{label}</Text>
        {sub ? <Muted style={{ fontSize: 13 }}>{sub}</Muted> : null}
      </View>
      {right ? <Muted style={{ fontSize: 13 }}>{right}</Muted> : null}
    </Pressable>
  );
}

function Chips({ options, value, onChange, labelOf }: { options: string[]; value: string; onChange: (v: string) => void; labelOf?: (v: string) => string }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {options.map((o) => {
        const on = value === o;
        return (
          <Pressable key={o || 'none'} onPress={() => onChange(o)} accessibilityRole="radio" accessibilityState={{ checked: on }}
            style={{ paddingHorizontal: 14, paddingVertical: 8, borderRadius: radius.pill, borderWidth: 1, borderColor: on ? colors.navy : colors.line, backgroundColor: on ? colors.navy : '#fff' }}>
            <Text style={{ fontFamily: fonts.bold, color: on ? '#fff' : colors.navy, textTransform: 'capitalize' }}>{labelOf ? labelOf(o) : o}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function Asked({ title, questions, values, orgId, onChange }: { title: string; questions: Question[]; values: Record<string, any>; orgId: string; onChange: (k: string, v: any) => void }) {
  return (
    <View style={{ gap: 10 }}>
      <Label>{title}</Label>
      <Questions questions={questions} values={values} organizationId={orgId} onChange={onChange} />
    </View>
  );
}

// One animal detail: choices when staff set them, else a typed box.
function AnimalField({ f, value, locked, offList, missing, onChange }: {
  f: AnimalFieldDef; value: string; locked: boolean; offList: boolean; missing: boolean; onChange: (v: string) => void;
}) {
  const label = `${f.label}${f.required ? ' *' : ''}`;
  if (locked) {
    return (
      <View style={{ gap: 6 }}>
        <Label>{label}</Label>
        <Text style={{ fontSize: 15, color: colors.navy, textTransform: 'capitalize' }}>{value}</Text>
      </View>
    );
  }
  if (f.type === 'select' && f.options.length) {
    return (
      <View style={{ gap: 6 }}>
        <Label>{label}</Label>
        <Chips options={f.options} value={offList ? '' : value} onChange={onChange} />
        {offList ? <Text style={{ fontSize: 13, color: colors.red }}>{value} isn&apos;t on the list: pick one.</Text> : missing ? <Text style={{ fontSize: 13, color: colors.red }}>Needed to enter.</Text> : null}
      </View>
    );
  }
  return (
    <Field label={label} value={value} onChangeText={onChange} error={missing ? 'Needed to enter.' : undefined}
      placeholder={f.type === 'date' ? 'YYYY-MM-DD' : undefined}
      keyboardType={f.type === 'number' ? 'decimal-pad' : f.type === 'date' ? 'numbers-and-punctuation' : 'default'}
      autoCapitalize={/tag|number/i.test(f.key) ? 'characters' : 'sentences'} />
  );
}

// The class for one picked division or ring: worked out when it can be,
// else a list to choose from; then any reason it can't be entered.
function RingDetail({ p, onClass }: { p: PlanItem; onClass: (id: string) => void }) {
  const showPicker = !p.birth && p.ringClasses.length > 1;
  return (
    <View style={{ gap: 8, paddingLeft: 32 }}>
      {p.byWeight && p.ringClasses.length ? (
        <>
          <ChoiceList items={[{ id: '', name: 'Placed by weight after weigh-in' }, ...p.ringClasses]} selected={p.cls?.id || 'none'} keyOf={(c) => c.id || 'none'}
            label={(c) => (c.id ? clsName(c) : c.name)} onSelect={(c) => onClass(c.id)} />
          <Muted style={{ fontSize: 13 }}>Classes here are set by weight, so you don&apos;t need to pick one.</Muted>
        </>
      ) : p.noClass ? (
        <Muted>{p.companion ? 'Shown in the same class.' : p.byWeight ? 'Classes are made by weight after weigh-in.' : 'No class to pick: the show office places entries in classes.'}</Muted>
      ) : p.birth ? (
        <Muted>{p.cls ? <>Class from the birth date: <Text style={{ fontFamily: fonts.bold, color: colors.navy }}>{p.cls.name}</Text></> : 'The class comes from the animal’s birth date.'}</Muted>
      ) : showPicker ? (
        <ChoiceList items={p.ringClasses} selected={p.cls?.id || ''} keyOf={(c) => c.id} label={clsName}
          sub={(c) => [c.entry_fee != null ? money(c.entry_fee) : '', c.description].filter(Boolean).join(' · ') || undefined} onSelect={(c) => onClass(c.id)} />
      ) : p.cls ? (
        <Muted>Class: <Text style={{ fontFamily: fonts.bold, color: colors.navy }}>{clsName(p.cls)}</Text></Muted>
      ) : <Muted>No classes here yet.</Muted>}
      {p.problem ? <Problem>{p.problem}</Problem> : null}
      {p.full ? <Text style={{ fontSize: 14, color: colors.amber }}>This class is full. You can join the waitlist.</Text> : null}
      {p.cls?.judging_method === 'danish' ? <Muted style={{ fontSize: 13 }}>Judged Danish (ribbon groups).</Muted> : null}
    </View>
  );
}

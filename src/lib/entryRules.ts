// The website's entry rules, so the app's entry form says the same things
// before the family taps Add to cart. Copied from the website's
// lib/entryEligibility.js, lateEntry.js, rings.js, companions.js, species.js
// and exhibitorClass.js; keep them in step. The server (createEntry) still
// has the final say.

type Row = Record<string, any>;

const GONE = ['scratched', 'withdrawn', 'cancelled', 'refunded', 'disqualified'];
export const LIVE_ENTRY = (e: Row) => !['scratched', 'withdrawn', 'cancelled', 'refunded'].includes(e.status);

// ---- Eligibility, capacity and per-exhibitor limits

function ageFromDob(dob?: string) {
  if (!dob) return null;
  const d = new Date(dob);
  if (isNaN(d.getTime())) return null;
  const now = new Date();
  let age = now.getFullYear() - d.getFullYear();
  const m = now.getMonth() - d.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < d.getDate())) age--;
  return age;
}

export function checkEligibility({ cls, exhibitor, animal }: { cls: Row; exhibitor?: Row | null; animal?: Row | null }) {
  const reasons: string[] = [];
  if (cls?.min_age || cls?.max_age) {
    const age = exhibitor?.date_of_birth ? ageFromDob(exhibitor.date_of_birth) : null;
    if (age != null) {
      if (cls.min_age && age < cls.min_age) reasons.push(`Must be at least ${cls.min_age} years old.`);
      if (cls.max_age && age > cls.max_age) reasons.push(`Must be ${cls.max_age} or younger.`);
    }
  }
  if (animal && cls?.sex_eligibility && cls.sex_eligibility !== 'any' && animal.sex && animal.sex !== cls.sex_eligibility) {
    reasons.push(`Animal sex must be ${cls.sex_eligibility}.`);
  }
  if (animal && Array.isArray(cls?.breed_eligibility) && cls.breed_eligibility.length && animal.breed && !cls.breed_eligibility.includes(animal.breed)) {
    reasons.push(`Breed ${animal.breed} not eligible.`);
  }
  return { ok: reasons.length === 0, reasons };
}

export function classFull(cls: Row, showEntries: Row[], classId: string) {
  const limit = cls?.capacity || cls?.entry_limit || 0;
  if (!limit) return false;
  return showEntries.filter((e) => e.class_id === classId && e.status !== 'scratched').length >= limit;
}

export function atCap(cls: Row, showEntries: Row[], exhibitorId: string, classId: string) {
  const cap = cls?.max_entries_per_exhibitor || 0;
  if (!cap) return false;
  return showEntries.filter((e) => e.exhibitor_id === exhibitorId && e.class_id === classId && e.status !== 'scratched').length >= cap;
}

export function groupCapMessage(dept: Row | undefined, division: Row | undefined, showEntries: Row[], exhibitorId: string) {
  const live = (e: Row) => e.exhibitor_id === exhibitorId && e.status !== 'scratched';
  for (const [node, key, word] of [[division, 'division_id', 'division'], [dept, 'department_id', 'department']] as [Row | undefined, string, string][]) {
    const cap = Number(node?.max_entries_per_exhibitor) || 0;
    if (!cap || !node?.id) continue;
    const count = showEntries.filter((e) => live(e) && e[key] === node.id).length;
    if (count >= cap) return `${node.name || 'This ' + word} allows a maximum of ${cap} entr${cap === 1 ? 'y' : 'ies'} per exhibitor.`;
  }
  return null;
}

export function findDuplicate(showEntries: Row[], exhibitorId: string, classId: string, isAnimal: boolean, cls: Row) {
  if (isAnimal) return null;
  if ((cls?.max_entries_per_exhibitor || 0) > 1) return null;
  return showEntries.find((e) => e.exhibitor_id === exhibitorId && e.class_id === classId && e.status !== 'scratched') || null;
}

// ---- Late entries: the current late period, whether entries are closed, the late fee

export function latePeriods(show?: Row | null): Row[] {
  return (show?.late_periods || [])
    .filter((p: Row) => p && p.start_date && p.end_date)
    .sort((a: Row, b: Row) => String(a.start_date).localeCompare(String(b.start_date)));
}

export function currentLatePeriod(show?: Row | null, now = new Date()) {
  const ts = now.getTime();
  return latePeriods(show).find((p) => ts >= new Date(p.start_date).getTime() && ts <= new Date(p.end_date).getTime()) || null;
}

export function entriesClosedFor(show?: Row | null, now = new Date()) {
  const closeDate = show?.entry_close_date ? new Date(show.entry_close_date) : null;
  if (!(closeDate && now > closeDate)) return false;
  if (latePeriods(show).length) return !currentLatePeriod(show, now);
  const lateClose = show?.late_entry_close_date ? new Date(show.late_entry_close_date) : null;
  return lateClose ? now > lateClose : true;
}

export function lateVerdict(show: Row | null | undefined, { cls, dept }: { cls?: Row | null; dept?: Row | null }) {
  const at = new Date();
  const period = currentLatePeriod(show, at);
  let isLate: boolean;
  if (latePeriods(show).length) isLate = !!period;
  else {
    const closeDate = show?.entry_close_date ? new Date(show.entry_close_date) : null;
    const lateClose = show?.late_entry_close_date ? new Date(show.late_entry_close_date) : null;
    isLate = !!(closeDate && at > closeDate && lateClose && at <= lateClose);
  }
  const fee = isLate ? Number([cls?.late_fee, period?.late_fee, dept?.late_fee].find((v) => Number(v) > 0) ?? 0) || 0 : 0;
  return { isLate, period, lateFee: fee };
}

// ---- Rings: one animal in more than one division of a department

export function ringSettings(dept?: Row | null) {
  const r = dept?.settings?.rings || {};
  return { enabled: r.enabled === true, fee_mode: r.fee_mode === 'combined' ? 'combined' : 'per_ring', combined_fee: Math.max(0, Number(r.combined_fee) || 0) };
}

export function ringSiblings(entries: Row[], { animalId, departmentId }: { animalId: string; departmentId: string }) {
  if (!animalId) return [];
  return (entries || []).filter((e) => e && e.animal_id === animalId && e.department_id === departmentId && !GONE.includes(e.status));
}

export function ringFee(baseFee: number, dept: Row | undefined, siblings: Row[]) {
  const base = Math.max(0, Number(baseFee) || 0);
  const r = ringSettings(dept);
  if (r.fee_mode !== 'combined' || !(r.combined_fee > 0)) return base;
  const paid = (siblings || []).reduce((s, e) => s + (Number(e.entry_fee) || 0), 0);
  return Math.round(Math.max(0, Math.min(base, r.combined_fee - paid)) * 100) / 100;
}

export function matchingClass(classes: Row[], divisionId: string, picked: Row | null) {
  if (!picked) return null;
  const inRing = (classes || []).filter((c) => c.division_id === divisionId);
  const key = (c: Row) => `${(c.code || '').trim().toLowerCase()}|${(c.name || '').trim().toLowerCase()}`;
  const exact = inRing.filter((c) => key(c) === key(picked));
  if (exact.length === 1) return exact[0];
  const byName = inRing.filter((c) => (c.name || '').trim().toLowerCase() === (picked.name || '').trim().toLowerCase());
  return byName.length === 1 ? byName[0] : null;
}

// ---- Shows run together (an ABL show alongside Market Lambs)

export const isCompanion = (d?: Row | null) => !!d?.runs_with_division_id && !d?.is_deleted;
export const companionTag = (d?: Row | null) => String(d?.runs_with_tag || d?.code || d?.name || '').trim().slice(0, 24);
export const companionsOf = (divisions: Row[], mainId: string) => (divisions || []).filter((d) => isCompanion(d) && d.runs_with_division_id === mainId);

// ---- Species: "Pig" matches a Swine department

const SPECIES: { key: string; label: string; words: string[] }[] = [
  { key: 'beef', label: 'Beef Cattle', words: ['beef', 'beef cattle', 'cattle', 'steer', 'heifer', 'cow', 'bull', 'calf', 'feeder calf', 'bovine', 'beef breeding'] },
  { key: 'dairy', label: 'Dairy Cattle', words: ['dairy', 'dairy cattle', 'dairy cow', 'dairy heifer', 'dairy cattle breeding'] },
  { key: 'swine', label: 'Swine', words: ['swine', 'pig', 'hog', 'barrow', 'gilt', 'boar', 'sow', 'market hog', 'market swine', 'feeder pig', 'porcine'] },
  { key: 'sheep', label: 'Sheep', words: ['sheep', 'lamb', 'ewe', 'ram', 'market lamb', 'breeding sheep', 'ovine'] },
  { key: 'goat', label: 'Goat', words: ['goat', 'meat goat', 'market goat', 'boer goat', 'wether', 'breeding doe', 'caprine'] },
  { key: 'dairy_goat', label: 'Dairy Goat', words: ['dairy goat', 'dairy doe'] },
  { key: 'rabbit', label: 'Rabbit', words: ['rabbit', 'bunny', 'meat pen', 'fryer'] },
  { key: 'poultry', label: 'Poultry', words: ['poultry', 'chicken', 'hen', 'rooster', 'pullet', 'broiler', 'turkey', 'duck', 'goose', 'geese', 'waterfowl', 'fowl', 'bantam'] },
  { key: 'cavy', label: 'Cavy', words: ['cavy', 'cavies', 'guinea pig'] },
  { key: 'horse', label: 'Horse', words: ['horse', 'pony', 'ponies', 'equine', 'mule', 'donkey'] },
  { key: 'llama', label: 'Llama & Alpaca', words: ['llama', 'alpaca', 'camelid', 'llama alpaca'] },
];
const norm = (v: unknown) => String(v ?? '').toLowerCase().replace(/&/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ');
const single = (w: string) => w.replace(/ies$/, 'y').replace(/([^s])s$/, '$1');
const WORDS = SPECIES.flatMap((s) => [s.label, s.key.replace('_', ' '), ...s.words].map((w) => [norm(w), s.key] as [string, string]))
  .sort((a, b) => b[0].length - a[0].length);

export function speciesKey(text: unknown) {
  const t = norm(text);
  if (!t) return '';
  const one = t.split(' ').map(single).join(' ');
  for (const [w, k] of WORDS) if (w === t || w === one) return k;
  for (const [w, k] of WORDS) if (new RegExp(`(^| )${w}( |$)`).test(one)) return k;
  return `other:${one}`;
}

// ---- Divisions entered by the exhibitor (showmanship): class from their age

const wholeYearsOn = (birth?: string, asOf?: string) => {
  if (!birth || !asOf) return null;
  const b = new Date(String(birth).slice(0, 10) + 'T00:00:00Z');
  const a = new Date(String(asOf).slice(0, 10) + 'T00:00:00Z');
  if (isNaN(b.getTime()) || isNaN(a.getTime())) return null;
  let y = a.getUTCFullYear() - b.getUTCFullYear();
  if (a.getUTCMonth() < b.getUTCMonth() || (a.getUTCMonth() === b.getUTCMonth() && a.getUTCDate() < b.getUTCDate())) y -= 1;
  return y;
};

export const isExhibitorDivision = (d?: Row | null) => d?.entry_basis === 'exhibitor';

export function exhibitorClassFor(classes: Row[], o: { division: Row; birthDate?: string; showStart?: string }): { cls: Row | null; age: number | null; problem: string } {
  const mine = (classes || []).filter((c) => c && c.division_id === o.division?.id && !c.is_deleted && (!c.status || c.status === 'active'));
  const aged = mine.filter((c) => c.min_age != null || c.max_age != null);
  if (!aged.length) return { cls: mine.length === 1 ? mine[0] : null, age: null, problem: mine.length ? '' : 'No classes here yet.' };
  if (!o.birthDate) return { cls: null, age: null, problem: "Add the exhibitor's birth date: the class comes from their age." };
  const fits = aged.map((c) => {
    const asOf = String(c.age_as_of_date || o.division?.age_as_of_date || o.showStart || new Date().toISOString()).slice(0, 10);
    const age = wholeYearsOn(o.birthDate, asOf);
    return { c, age, ok: age != null && age >= (c.min_age ?? 0) && age <= (c.max_age ?? 200) };
  });
  const ok = fits.filter((f) => f.ok).sort((a, b) => ((a.c.max_age ?? 200) - (a.c.min_age ?? 0)) - ((b.c.max_age ?? 200) - (b.c.min_age ?? 0)));
  if (ok.length) return { cls: ok[0].c, age: ok[0].age, problem: '' };
  const age = fits[0]?.age ?? null;
  return { cls: null, age, problem: age == null ? "Add the exhibitor's birth date." : `No class here for an exhibitor aged ${age}.` };
}

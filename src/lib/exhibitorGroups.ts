// Creative Arts age and special groups, the same rules as the website
// (src/lib/exhibitorGroups.js in Fair Central). A show turns them on under
// Creative Arts → Settings; each entry records the exhibitor's groups.

export type AgeGroup = { name: string; min_age?: number | null; max_age?: number | null };
export type GroupSettings = { enabled: boolean; as_of: 'jan1' | 'start' | 'date'; as_of_date: string; age_groups: AgeGroup[]; special_groups: string[] };

const isDate = (v: unknown) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ''));

export function groupSettings(g: any): GroupSettings {
  const s = g || {};
  return {
    enabled: s.enabled === true,
    as_of: ['jan1', 'start', 'date'].includes(s.as_of) ? s.as_of : 'jan1',
    as_of_date: s.as_of_date || '',
    age_groups: Array.isArray(s.age_groups) ? s.age_groups : [],
    special_groups: Array.isArray(s.special_groups) ? s.special_groups : [],
  };
}

export function asOfDate(show: { start_date?: string } | undefined, s: GroupSettings) {
  const start = String(show?.start_date || '').slice(0, 10);
  if (s.as_of === 'date' && isDate(s.as_of_date)) return s.as_of_date;
  if (s.as_of === 'start' && isDate(start)) return start;
  const year = isDate(start) ? start.slice(0, 4) : String(new Date().getFullYear());
  return `${year}-01-01`;
}

export function yearsOn(birth: string | undefined, asOf: string) {
  const b = String(birth || '').slice(0, 10);
  if (!isDate(b) || !isDate(asOf)) return null;
  let years = Number(asOf.slice(0, 4)) - Number(b.slice(0, 4));
  if (asOf.slice(5) < b.slice(5)) years -= 1;
  return years >= 0 ? years : null;
}

/** { age, age_group, special_group } for an exhibitor at a show. */
export function placeExhibitor(show: { start_date?: string } | undefined, s: GroupSettings, dob: string | undefined, special: string) {
  if (!s.enabled) return { age: null as number | null, age_group: '', special_group: '' };
  const age = yearsOn(dob, asOfDate(show, s));
  const group = age == null ? null : s.age_groups.find((g) => age >= (g.min_age ?? 0) && age <= (g.max_age ?? 150)) || null;
  return { age, age_group: group?.name || '', special_group: s.special_groups.includes(special) ? special : '' };
}

export const ageRange = (g: AgeGroup) => (g.max_age == null ? `${g.min_age ?? 0}+` : `${g.min_age ?? 0}–${g.max_age}`);

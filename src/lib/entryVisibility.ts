// Same rules as the website (src/lib/entryVisibility.js in Fair Central):
// a division hidden from the entry form hides its sub-divisions and classes,
// and classes with their own hide flag are dropped too.

type Division = { id: string; hide_from_entry?: boolean; parent_division_id?: string | null; [k: string]: any };
type ShowClass = { id: string; division_id?: string; hide_from_entry_form?: boolean; birth_date_from?: string; birth_date_to?: string; [k: string]: any };

export function hiddenDivisionIds(divisions: Division[] = []) {
  const byId = new Map(divisions.map((d) => [d.id, d]));
  const hidden = new Set<string>();
  const isHidden = (div: Division | undefined, seen = new Set<string>()): boolean => {
    if (!div || seen.has(div.id)) return false;
    if (div.hide_from_entry === true) return true;
    if (!div.parent_division_id) return false;
    seen.add(div.id);
    return isHidden(byId.get(div.parent_division_id), seen);
  };
  for (const div of divisions) if (isHidden(div)) hidden.add(div.id);
  return hidden;
}

export function entryCatalog(divisions: Division[] = [], classes: ShowClass[] = []) {
  const hidden = hiddenDivisionIds(divisions);
  return {
    divisions: divisions.filter((d) => !hidden.has(d.id)),
    classes: classes.filter((c) => c.hide_from_entry_form !== true && !hidden.has(c.division_id || '')),
  };
}

// Birth-date placement, the same rules as the server (base44/shared/birthdateClass.ts).
// A class's range is its born-from / born-to dates, or else its age band in
// days on its as-of date. A division places by birth date when set to, or when
// every class on its entry form has a range.
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const dayMs = (s: string) => new Date(`${String(s).slice(0, 10)}T00:00:00Z`).getTime();
const before = (asOf: string, days: number) => new Date(dayMs(asOf) - days * 86400000).toISOString().slice(0, 10);
const numOrNull = (v: unknown) => (v === null || v === undefined || v === '' ? null : Number(v));
const onEntryForm = (c: ShowClass) => !!c && c.is_deleted !== true && c.hide_from_entry_form !== true && (!c.status || c.status === 'active');

export function birthRange(c: ShowClass | undefined) {
  if (!c) return null;
  const from = String(c.birth_date_from || '').slice(0, 10);
  const to = String(c.birth_date_to || '').slice(0, 10);
  if (DATE.test(from) && DATE.test(to)) return { from, to };
  const asOf = String(c.age_as_of_date || '').slice(0, 10);
  const minD = numOrNull(c.min_age_days);
  const maxD = numOrNull(c.max_age_days);
  if (DATE.test(asOf) && (minD !== null || maxD !== null)) {
    return { from: maxD !== null ? before(asOf, maxD) : '0000-01-01', to: before(asOf, minD !== null ? minD : 0) };
  }
  return null;
}

export function isBirthDateDivision(division: Division | undefined, classes: ShowClass[] = []) {
  if (!division) return false;
  if (division.class_break_method === 'birthdate') return true;
  if (division.class_break_method && division.class_break_method !== 'manual') return false;
  const shown = classes.filter((c) => c.division_id === division.id && onEntryForm(c));
  return shown.length > 0 && shown.every((c) => !!birthRange(c));
}

// The class an animal born on birthDate goes in, narrowest range first; null when none.
export function classForBirthDate(classes: ShowClass[] = [], divisionId: string, birthDate?: string | null) {
  const bd = String(birthDate || '').slice(0, 10);
  if (!DATE.test(bd)) return null;
  const matches = classes.filter((c) => c.division_id === divisionId && onEntryForm(c))
    .map((c) => ({ c, r: birthRange(c) }))
    .filter((x): x is { c: ShowClass; r: { from: string; to: string } } => !!x.r && bd >= x.r.from && bd <= x.r.to)
    .sort((a, b) => (dayMs(a.r.to) - dayMs(a.r.from)) - (dayMs(b.r.to) - dayMs(b.r.from)));
  return matches[0]?.c || null;
}

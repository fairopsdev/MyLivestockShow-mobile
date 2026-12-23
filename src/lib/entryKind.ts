// Livestock or creative arts, the same rule as the website (src/lib/entryKind.js
// in Fair Central): a department is creative arts when it is a Creative Arts
// department or doesn't take animals; everything else is livestock.

export type Kind = 'livestock' | 'creative';
export const CREATIVE_ARTS_TYPE = 'home_economics_creative_arts';

type Dept = { id?: string; division_type?: string; entry_type?: string } | null | undefined;

export function deptKind(d: Dept): Kind {
  if (!d) return 'livestock';
  if (d.division_type === CREATIVE_ARTS_TYPE) return 'creative';
  if (d.division_type === 'livestock') return 'livestock';
  if (d.entry_type && d.entry_type !== 'animal') return 'creative';
  return 'livestock';
}

/** An entry's kind: the server sends `kind` on account entries; otherwise from its department. */
export function entryKind(e: { kind?: string; animal_name?: string | null; item_description?: string | null }, dept?: Dept): Kind {
  if (e.kind === 'livestock' || e.kind === 'creative') return e.kind;
  if (dept) return deptKind(dept);
  if (e.animal_name) return 'livestock';
  return e.item_description ? 'creative' : 'livestock';
}

export const KIND_LABEL: Record<Kind, string> = { livestock: 'Livestock', creative: 'Creative arts' };

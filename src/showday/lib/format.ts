import { colors } from './theme';

export function ringStatus(status: string) {
  if (status === 'running') return { label: 'Judging', fg: '#fff', bg: colors.green };
  if (status === 'paused') return { label: 'Paused', fg: colors.amber, bg: colors.amberSoft };
  if (status === 'done') return { label: 'Finished', fg: colors.muted, bg: '#E4E8EF' };
  return { label: 'Waiting', fg: colors.navy, bg: '#E6EEF9' };
}

export const ordinal = (n: number) => {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`;
};

export const backNumber = (n: string | number | null) => (n === null || n === undefined || n === '' ? '' : `#${n}`);

export function since(iso: string | null) {
  if (!iso) return '';
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  return `${h} h ${mins % 60} min`;
}

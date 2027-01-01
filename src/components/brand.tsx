import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { IconName } from '@/components/ui';
import { colors, radius, space } from '@/lib/theme';
import { fonts } from '@/lib/fonts';

// Small pieces of the Fair Central look shared by the new screens.

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

/** "JUL / 14" on a small card. */
export function DateBlock({ date, tint = colors.blueSoft, fg = colors.brandBlue, size = 46 }: { date?: string | null; tint?: string; fg?: string; size?: number }) {
  const d = String(date || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return null;
  const [, m, day] = d.split('-').map(Number);
  return (
    <View style={[s.date, { width: size, backgroundColor: tint }]} accessibilityLabel={`${MONTHS[m - 1]} ${day}`}>
      <Text style={[s.dateMon, { color: fg }]}>{MONTHS[m - 1]}</Text>
      <Text style={[s.dateDay, fg === '#fff' && { color: '#fff' }]}>{String(day).padStart(2, '0')}</Text>
    </View>
  );
}

/** A colored circle with an icon, as on the quick buttons and lists. */
export function IconCircle({ name, bg, fg, size = 40 }: { name: IconName; bg: string; fg: string; size?: number }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name={name} size={size * 0.5} color={fg} />
    </View>
  );
}

export function LiveBadge({ label = 'LIVE', onDark = false }: { label?: string; onDark?: boolean }) {
  return (
    <View style={[s.live, onDark ? { backgroundColor: colors.red } : { backgroundColor: colors.redSoft }]}>
      <View style={[s.liveDot, { backgroundColor: onDark ? '#fff' : colors.red }]} />
      <Text style={[s.liveText, { color: onDark ? '#fff' : colors.red }]}>{label}</Text>
    </View>
  );
}

export function Pill({ label, fg, bg }: { label: string; fg: string; bg: string }) {
  return <View style={[s.pill, { backgroundColor: bg }]}><Text style={[s.pillText, { color: fg }]}>{label}</Text></View>;
}

/** A round quick button with a label under it. */
export function QuickButton({ icon, label, bg, fg, onPress }: { icon: IconName; label: string; bg: string; fg: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [s.quick, pressed && { opacity: 0.7 }]}>
      <IconCircle name={icon} bg={bg} fg={fg} />
      <Text style={s.quickLabel} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}

/** "12 DAYS TO GO" */
export function Countdown({ days, onDark = true }: { days: number; onDark?: boolean }) {
  if (days < 0) return null;
  return (
    <View style={[s.count, { backgroundColor: onDark ? 'rgba(255,255,255,0.1)' : colors.goldSoft }]}>
      <Text style={[s.countNum, { color: onDark ? colors.gold : colors.navy }]}>{days === 0 ? 'TODAY' : days}</Text>
      {days > 0 ? <Text style={[s.countLabel, { color: onDark ? '#C9D6EA' : colors.muted }]}>{days === 1 ? 'DAY TO GO' : 'DAYS TO GO'}</Text> : null}
    </View>
  );
}

export function daysUntil(date?: string | null, today = new Date()) {
  const d = String(date || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return null;
  const [y, m, day] = d.split('-').map(Number);
  const a = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.round((Date.UTC(y, m - 1, day) - a) / 86400000);
}

const s = StyleSheet.create({
  date: { borderRadius: radius.sm, paddingVertical: 5, alignItems: 'center' },
  dateMon: { fontSize: 11, fontFamily: fonts.black, letterSpacing: 0.3 },
  dateDay: { fontSize: 18, fontFamily: fonts.heading, color: colors.navy, lineHeight: 20 },
  live: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 9, paddingVertical: 3, borderRadius: radius.pill, alignSelf: 'flex-start' },
  liveDot: { width: 7, height: 7, borderRadius: 4 },
  liveText: { fontSize: 11, fontFamily: fonts.black, letterSpacing: 0.6 },
  pill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, alignSelf: 'flex-start' },
  pillText: { fontSize: 12, fontFamily: fonts.black },
  quick: { flex: 1, alignItems: 'center', gap: 6, paddingVertical: space.md, paddingHorizontal: 4, borderRadius: radius.md, backgroundColor: '#fff', borderWidth: 1, borderColor: colors.cardLine },
  quickLabel: { fontSize: 12, fontFamily: fonts.black, color: colors.navy },
  count: { alignItems: 'center', paddingVertical: 6, paddingHorizontal: 10, borderRadius: 10 },
  countNum: { fontSize: 24, fontFamily: fonts.heading, lineHeight: 26 },
  countLabel: { fontSize: 10, fontFamily: fonts.heading, marginTop: 2 },
});

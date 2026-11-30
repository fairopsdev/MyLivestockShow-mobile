import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps, ReactNode } from 'react';
import {
  ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View,
  type StyleProp, type TextInputProps, type TextProps, type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, radius, space } from '@/showday/lib/theme';

export type IconName = ComponentProps<typeof Ionicons>['name'];

// Screens are centred and capped in width, so the app reads well on a phone,
// a tablet at the ring and a laptop browser alike.
export function Screen({ children, refreshing, onRefresh, wide }: { children: ReactNode; refreshing?: boolean; onRefresh?: () => void; wide?: boolean }) {
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.bg }}
      contentContainerStyle={{ padding: space.lg, paddingBottom: insets.bottom + space.xxl, alignItems: 'center' }}
      keyboardShouldPersistTaps="handled"
      refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} /> : undefined}
    >
      <View style={{ width: '100%', maxWidth: wide ? 1200 : 820, gap: space.md }}>{children}</View>
    </ScrollView>
  );
}

export function Card({ children, style, onPress }: { children: ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void }) {
  const body = <View style={[s.card, style]}>{children}</View>;
  if (!onPress) return body;
  return (
    <Pressable onPress={onPress} style={({ pressed }) => (pressed ? { opacity: 0.75 } : undefined)} accessibilityRole="button">
      {body}
    </Pressable>
  );
}

export function Title({ children, style }: TextProps & { children: ReactNode }) {
  return <Text style={[s.title, style]}>{children}</Text>;
}

export function Muted({ children, style, ...rest }: TextProps & { children: ReactNode }) {
  return <Text style={[s.muted, style]} {...rest}>{children}</Text>;
}

export function SectionTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <View style={s.section}>
      <Text style={s.sectionText}>{children}</Text>
      {right}
    </View>
  );
}

type ButtonProps = {
  title: string;
  onPress: () => void;
  icon?: IconName;
  variant?: 'primary' | 'secondary' | 'danger' | 'gold' | 'ghost';
  disabled?: boolean;
  loading?: boolean;
  small?: boolean;
  style?: StyleProp<ViewStyle>;
};

export function Button({ title, onPress, icon, variant = 'primary', disabled, loading, small, style }: ButtonProps) {
  const v = {
    primary: { bg: colors.navy, fg: '#fff', border: colors.navy },
    secondary: { bg: '#fff', fg: colors.navy, border: colors.line },
    danger: { bg: '#fff', fg: colors.red, border: '#F1C3BE' },
    gold: { bg: colors.gold, fg: colors.navy, border: colors.gold },
    ghost: { bg: 'transparent', fg: colors.action, border: 'transparent' },
  }[variant];
  const off = disabled || loading;
  return (
    <Pressable
      onPress={onPress}
      disabled={off}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!off }}
      style={({ pressed }) => [
        s.button,
        small && s.buttonSmall,
        { backgroundColor: v.bg, borderColor: v.border, opacity: off ? 0.5 : pressed ? 0.8 : 1 },
        style,
      ]}
    >
      {loading ? <ActivityIndicator color={v.fg} /> : icon ? <Ionicons name={icon} size={small ? 16 : 19} color={v.fg} /> : null}
      <Text style={[s.buttonText, small && { fontSize: 14 }, { color: v.fg }]}>{title}</Text>
    </Pressable>
  );
}

export function Badge({ label, fg = colors.navy, bg = colors.bg }: { label: string; fg?: string; bg?: string }) {
  return (
    <View style={[s.badge, { backgroundColor: bg }]}>
      <Text style={[s.badgeText, { color: fg }]} numberOfLines={1}>{label}</Text>
    </View>
  );
}

export function Loading() {
  return <View style={{ padding: space.xxl, alignItems: 'center' }}><ActivityIndicator color={colors.navy} /></View>;
}

export function Notice({ children, tone = 'info' }: { children: ReactNode; tone?: 'info' | 'error' | 'success' | 'warn' }) {
  const t = {
    info: { bg: '#E6EEF9', fg: colors.navy },
    error: { bg: colors.redSoft, fg: colors.red },
    success: { bg: colors.greenSoft, fg: colors.green },
    warn: { bg: colors.amberSoft, fg: colors.amber },
  }[tone];
  return <View style={[s.notice, { backgroundColor: t.bg }]}><Text style={{ color: t.fg, fontSize: 15, lineHeight: 21 }}>{children}</Text></View>;
}

export function Empty({ icon, title, body, action }: { icon: IconName; title: string; body?: string; action?: ReactNode }) {
  return (
    <View style={s.empty}>
      <Ionicons name={icon} size={40} color={colors.faint} />
      <Text style={s.emptyTitle}>{title}</Text>
      {body ? <Muted style={{ textAlign: 'center' }}>{body}</Muted> : null}
      {action}
    </View>
  );
}

export function Field({ label, ...props }: TextInputProps & { label: string }) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={s.label}>{label}</Text>
      <TextInput placeholderTextColor={colors.faint} {...props} style={[s.input, props.style]} />
    </View>
  );
}

export function Segmented<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { value: T; label: string }[] }) {
  return (
    <View style={s.segment}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable key={o.value} onPress={() => onChange(o.value)} style={[s.segmentItem, on && s.segmentOn]} accessibilityRole="tab" accessibilityState={{ selected: on }}>
            <Text style={[s.segmentText, on && { color: '#fff' }]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Row({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' }, style]}>{children}</View>;
}

const s = StyleSheet.create({
  card: { backgroundColor: colors.card, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, padding: space.lg, gap: space.sm },
  title: { fontSize: 24, fontWeight: '800', color: colors.navy, letterSpacing: -0.3 },
  muted: { fontSize: 15, color: colors.muted, lineHeight: 21 },
  section: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: space.sm },
  sectionText: { fontSize: 13, fontWeight: '800', letterSpacing: 1.2, color: colors.muted, textTransform: 'uppercase' },
  button: { minHeight: 52, borderRadius: radius.md, borderWidth: 1, paddingHorizontal: space.lg, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm },
  buttonSmall: { minHeight: 40, paddingHorizontal: space.md },
  buttonText: { fontSize: 16, fontWeight: '800' },
  badge: { borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4, alignSelf: 'flex-start' },
  badgeText: { fontSize: 12, fontWeight: '800' },
  notice: { borderRadius: radius.md, padding: space.md },
  empty: { alignItems: 'center', gap: space.sm, padding: space.xxl },
  emptyTitle: { fontSize: 18, fontWeight: '800', color: colors.navy },
  label: { fontSize: 14, fontWeight: '700', color: colors.navy },
  input: { minHeight: 50, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, backgroundColor: '#fff', paddingHorizontal: space.md, fontSize: 17, color: colors.ink },
  segment: { flexDirection: 'row', backgroundColor: '#E4E8EF', borderRadius: radius.md, padding: 4, gap: 4 },
  segmentItem: { flex: 1, minHeight: 44, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center' },
  segmentOn: { backgroundColor: colors.navy },
  segmentText: { fontSize: 15, fontWeight: '800', color: colors.navy },
});

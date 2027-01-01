import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { inCart } from '@/lib/archive';
import { useAccount } from '@/lib/data';
import { colors, radius } from '@/lib/theme';
import { fonts } from '@/lib/fonts';

// The cart in the top bar of every tab: an outline cart when empty; gold with
// a red count and "Checkout" when entries are waiting to be paid.
export function CartButton() {
  const account = useAccount();
  const n = (account.data?.entries || []).filter(inCart).length;
  return (
    <Pressable onPress={() => router.push('/cart')} hitSlop={8}
      accessibilityRole="button" accessibilityLabel={n ? `Cart: ${n} waiting, checkout needed` : 'Cart'}
      style={({ pressed }) => [s.btn, n ? s.full : s.empty, pressed && { opacity: 0.75 }]}>
      <Ionicons name="cart" size={20} color={colors.navy} />
      {n ? <Text style={s.label}>Checkout</Text> : null}
      {n ? <View style={s.dot}><Text style={s.dotText}>{n > 99 ? '99+' : n}</Text></View> : null}
    </Pressable>
  );
}

const s = StyleSheet.create({
  btn: { marginRight: 12, height: 36, minWidth: 40, paddingHorizontal: 10, borderRadius: radius.sm, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  empty: { borderWidth: 1, borderColor: colors.line, backgroundColor: '#fff' },
  full: { backgroundColor: colors.brandGold },
  label: { fontSize: 13, fontFamily: fonts.heading, color: colors.navy },
  dot: { position: 'absolute', top: -7, right: -7, minWidth: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: '#fff', backgroundColor: colors.red, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3 },
  dotText: { color: '#fff', fontSize: 10, fontFamily: fonts.heading },
});

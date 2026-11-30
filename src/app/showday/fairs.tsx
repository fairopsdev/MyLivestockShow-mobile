import { router } from 'expo-router';
import { Text } from 'react-native';

import { Badge, Card, Empty, Loading, Muted, Screen } from '@/showday/components/ui';
import { useAuth } from '@/lib/auth';
import { useFair } from '@/showday/lib/fair';
import { colors } from '@/showday/lib/theme';

const ROLE = { admin: 'Admin', staff: 'Staff', steward: 'Ring steward', support: 'Fair Central support' } as const;

export default function Fairs() {
  const { fairs, fair, loading, choose } = useFair();
  const { signOut } = useAuth();
  if (loading) return <Loading />;
  return (
    <Screen>
      {!fairs.length ? (
        <Empty icon="ribbon-outline" title="No fairs yet" body="Your Fair Central account isn't set up for Show Day at any fair. Ask the fair's admin to give you the Ring steward role or Entry access." />
      ) : null}
      {fairs.map((f) => (
        <Card key={f.id} onPress={() => { choose(f.id); router.replace('/showday'); }} style={f.id === fair?.id ? { borderColor: colors.navy, borderWidth: 2 } : undefined}>
          <Text style={{ fontSize: 19, fontWeight: '800', color: colors.navy }}>{f.name}</Text>
          <Badge label={ROLE[f.role] || f.role} />
        </Card>
      ))}
      <Muted style={{ textAlign: 'center', marginTop: 12 }} onPress={signOut}>Sign out</Muted>
    </Screen>
  );
}

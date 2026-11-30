import Ionicons from '@expo/vector-icons/Ionicons';
import { Redirect, router, Stack } from 'expo-router';
import { Pressable, Text, View } from 'react-native';

import { Badge, Button, Card, Empty, Loading, Muted, Notice, Screen, SectionTitle } from '@/showday/components/ui';
import { errorText } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useShows } from '@/showday/lib/data';
import { useFair } from '@/showday/lib/fair';
import { ringStatus } from '@/showday/lib/format';
import { colors } from '@/showday/lib/theme';

// Home: the fair's running shows and their rings. Tap a ring to run it.
export default function Home() {
  const { fair, fairs, loading } = useFair();
  const { signOut } = useAuth();
  const shows = useShows(fair?.id);

  const header = (
    <Stack.Screen
      options={{
        title: fair?.name || 'Show Day',
        headerRight: () => (
          <Pressable onPress={() => (fairs.length > 1 ? router.push('/showday/fairs') : signOut())} hitSlop={12} accessibilityRole="button"
            accessibilityLabel={fairs.length > 1 ? 'Change fair' : 'Sign out'}>
            <Text style={{ color: colors.action, fontWeight: '800', fontSize: 15 }}>{fairs.length > 1 ? 'Change fair' : 'Sign out'}</Text>
          </Pressable>
        ),
      }}
    />
  );

  if (loading) return <Loading />;
  if (!fair) {
    if (fairs.length > 1) return <Redirect href="/showday/fairs" />;
    return (
      <Screen>
        {header}
        <Empty icon="ribbon-outline" title="No fairs yet"
          body="Your Fair Central account isn't set up for Show Day at any fair. Ask the fair's admin to give you the Ring steward role or Entry access."
          action={<Button title="Sign out" variant="secondary" onPress={signOut} />} />
      </Screen>
    );
  }

  const list = shows.data || [];
  // Class breaks are for entry staff (admins and staff), not ring stewards.
  const canBreak = fair.role === 'admin' || fair.role === 'staff';
  return (
    <Screen refreshing={shows.isRefetching} onRefresh={() => shows.refetch()}>
      {header}
      {shows.isLoading ? <Loading /> : null}
      {shows.error ? <Notice tone="error">{errorText(shows.error)}</Notice> : null}
      {!shows.isLoading && !list.length ? (
        <Empty icon="calendar-outline" title="No shows running" body="When a show is open or in progress at this fair, it shows up here." />
      ) : null}
      {list.map((show) => (
        <View key={show.id} style={{ gap: 10 }}>
          <SectionTitle right={show.notifications === false ? <Badge label="Notifications off" fg={colors.amber} bg={colors.amberSoft} /> : null}>{show.name}</SectionTitle>
          {!show.rings.length ? (
            <Card>
              <Muted>No rings set up for this show yet. Fair staff add rings and their class order in Entry → Ring Console.</Muted>
            </Card>
          ) : null}
          {show.rings.map((ring) => {
            const st = ringStatus(ring.status);
            const left = ring.queue.filter((q) => q.state === 'queued').length;
            return (
              <Card key={ring.id} onPress={() => router.push({ pathname: '/showday/ring/[id]', params: { id: ring.id, show: show.id } })}>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <Text style={{ fontSize: 21, fontWeight: '800', color: colors.navy }}>{ring.name}</Text>
                  <Badge label={st.label} fg={st.fg} bg={st.bg} />
                </View>
                <Text style={{ fontSize: 16, color: colors.ink }} numberOfLines={1}>
                  {ring.current_class_name ? `In the ring: ${ring.current_class_name}` : 'Nothing in the ring'}
                </Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                  <Muted>{left} {left === 1 ? 'class' : 'classes'} waiting</Muted>
                  <Ionicons name="chevron-forward" size={20} color={colors.faint} />
                </View>
              </Card>
            );
          })}
          {canBreak ? (
            <Button title="Class breaks" variant="secondary" onPress={() => router.push({ pathname: '/showday/breaks/[showId]', params: { showId: show.id } })} />
          ) : null}
        </View>
      ))}
    </Screen>
  );
}

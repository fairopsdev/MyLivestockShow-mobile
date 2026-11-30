import { Stack } from 'expo-router';

import { FairProvider } from '@/showday/lib/fair';
import { colors } from '@/showday/lib/theme';

// Show Day: run a show ring, take scratches at the gate and post placings.
// Ring stewards and fair staff reach it from the Me tab; exhibitors never see it.
export default function ShowDayLayout() {
  return (
    <FairProvider enabled>
      <Stack
        screenOptions={{
          headerTintColor: colors.navy,
          headerTitleStyle: { fontWeight: '800', color: colors.navy },
          headerStyle: { backgroundColor: '#fff' },
          headerShadowVisible: false,
          contentStyle: { backgroundColor: colors.bg },
          headerBackButtonDisplayMode: 'minimal',
        }}>
        <Stack.Screen name="index" options={{ title: 'Show Day' }} />
        <Stack.Screen name="fairs" options={{ title: 'Choose a fair' }} />
        <Stack.Screen name="ring/[id]" options={{ title: 'Ring' }} />
        <Stack.Screen name="class/[id]" options={{ title: 'Class' }} />
        <Stack.Screen name="breaks/[showId]" options={{ title: 'Class breaks' }} />
      </Stack>
    </FairProvider>
  );
}

import { Stack, useLocalSearchParams } from 'expo-router';

import { ClassPanel } from '@/showday/components/ClassPanel';
import { Loading, Screen } from '@/showday/components/ui';
import { useRoster } from '@/showday/lib/data';
import { useFair } from '@/showday/lib/fair';

// One class on its own screen (the ring screen shows the same panel inline).
export default function ClassScreen() {
  const { id, name } = useLocalSearchParams<{ id: string; name?: string }>();
  const { fair } = useFair();
  const org = fair?.id;
  const q = useRoster(org, id);
  return (
    <Screen refreshing={q.isRefetching} onRefresh={() => q.refetch()}>
      <Stack.Screen options={{ title: q.data?.class.name || name || 'Class' }} />
      {org && id ? <ClassPanel org={org} classId={id} /> : <Loading />}
    </Screen>
  );
}

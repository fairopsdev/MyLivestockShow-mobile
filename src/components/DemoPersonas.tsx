import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, Text, View } from 'react-native';

import { call, loadToken } from '@/lib/api';
import { useAuth } from '@/lib/auth';

// Demo personas (Fair Central's demoPersonas function): switch this app to one
// of six demo accounts in the Barn County Fair demo fair, and back. Only
// platform admins and the demo accounts see it; for anyone else it asks
// Fair Central nothing.

const PERSONA_EMAIL = /\+demo-[a-z]+@gmail\.com$/i;
const RETURN_KEY = 'fc-demo-return-token';

type Persona = { key: string; label: string; who: string; has_account: boolean };
type PersonaList = { current: string | null; ready: boolean; personas: Persona[] };

const isPlatformAdmin = (u: any) => (u?.data?.platform_role || u?.platform_role) === 'platform_admin';

export function DemoPersonas() {
  const { user, switchAccount } = useAuth();
  const eligible = !!user && (isPlatformAdmin(user) || PERSONA_EMAIL.test(user.email || ''));
  const list = useQuery({
    queryKey: ['demo-personas', user?.id],
    enabled: eligible,
    retry: false,
    staleTime: 5 * 60_000,
    queryFn: () => call<PersonaList>('demoPersonas', { action: 'list' }),
  });
  const [back, setBack] = useState<string | null>(null);
  const [busy, setBusy] = useState('');
  useEffect(() => {
    SecureStore.getItemAsync(RETURN_KEY).then(setBack).catch(() => setBack(null));
  }, [user?.id]);
  if (!eligible || !list.data?.personas) return null;
  const data = list.data;

  const go = async (key: string) => {
    if (busy) return;
    setBusy(key);
    try {
      let token = '';
      if (key === '__back') {
        token = back || '';
        await SecureStore.deleteItemAsync(RETURN_KEY);
      } else {
        const res = await call<{ access_token: string }>('demoPersonas', { action: 'switch', key });
        // Keep your own sign-in to come back to (only when leaving your own account).
        if (!data.current) {
          const mine = await loadToken();
          if (mine) await SecureStore.setItemAsync(RETURN_KEY, mine);
        }
        token = res.access_token;
      }
      if (!token) throw new Error('Nothing to switch to.');
      await switchAccount(token);
      router.replace('/');
    } catch (e) {
      Alert.alert("Couldn't switch", e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      setBusy('');
    }
  };

  const options = [
    ...data.personas.map((p) => ({ key: p.key, label: p.label, note: p.has_account ? p.who : 'Not set up yet', off: !p.has_account || !data.ready || p.key === data.current })),
    ...(data.current && back ? [{ key: '__back', label: 'My own account', note: 'Back to how you signed in', off: false }] : []),
  ];
  return (
    <View style={{ borderWidth: 1, borderColor: '#F0D58A', backgroundColor: '#FFF4D6', borderRadius: 14, padding: 14, gap: 8 }}>
      <Text style={{ fontWeight: '700', color: '#6B4A00', fontSize: 15 }}>
        {data.current ? `Demo: ${data.personas.find((p) => p.key === data.current)?.label || ''}` : 'Demo personas'}
      </Text>
      {!data.ready && <Text style={{ color: '#6B4A00', fontSize: 12 }}>Add DEMO_PASSWORD in Base44 Secrets to switch.</Text>}
      {options.map((o) => (
        <Pressable
          key={o.key}
          accessibilityRole="button"
          accessibilityState={{ disabled: o.off || !!busy }}
          disabled={o.off || !!busy}
          onPress={() => go(o.key)}
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, paddingHorizontal: 10, borderRadius: 10, backgroundColor: pressed ? '#F7E3A8' : '#FFFFFF', opacity: o.off ? 0.5 : 1 })}
        >
          <View style={{ flex: 1 }}>
            <Text style={{ fontWeight: '600', color: '#3D2A00' }}>{o.label}{o.key === data.current ? ' (now)' : ''}</Text>
            <Text style={{ fontSize: 12, color: '#6B4A00' }}>{o.note}</Text>
          </View>
          {busy === o.key && <ActivityIndicator />}
        </Pressable>
      ))}
    </View>
  );
}

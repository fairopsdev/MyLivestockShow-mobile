import { useQueryClient } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Text } from 'react-native';

import { Button, Card, Field, Loading, Muted, Notice, Screen, SectionTitle } from '@/components/ui';
import { call, errorText } from '@/lib/api';
import { keys, useProfile } from '@/lib/data';
import { colors } from '@/lib/theme';
import { fonts } from '@/lib/fonts';

// Add or edit one of the family's exhibitors (Fair Central's savePerson). A
// person's details are the same at every fair: saving updates them everywhere,
// along with the name on their entries. Exhibitor numbers stay with each fair.

type Props = { keyboardType?: 'phone-pad' | 'email-address' | 'number-pad'; autoCapitalize?: 'none' | 'characters' | 'words'; autoComplete?: any };
const GROUPS: { title: string; fields: [string, string, Props?][] }[] = [
  { title: 'Exhibitor', fields: [
    ['first_name', 'First name', { autoComplete: 'given-name' }],
    ['last_name', 'Last name', { autoComplete: 'family-name' }],
    ['preferred_name', 'Goes by (optional)'],
  ] },
  { title: 'Contact', fields: [
    ['phone', 'Phone', { keyboardType: 'phone-pad' }],
    ['email', 'Email', { keyboardType: 'email-address', autoCapitalize: 'none' }],
  ] },
  { title: 'Club and school', fields: [
    ['county', 'County'], ['club', 'Club'], ['chapter', 'FFA chapter'], ['school', 'School'], ['grade', 'Grade'],
  ] },
  { title: 'Address', fields: [
    ['address', 'Street address'], ['city', 'City'],
    ['state', 'State', { autoCapitalize: 'characters' }], ['zip', 'ZIP', { keyboardType: 'number-pad' }],
  ] },
  { title: 'Parent or guardian', fields: [
    ['guardian_name', 'Name'], ['guardian_phone', 'Phone', { keyboardType: 'phone-pad' }],
    ['guardian_email', 'Email', { keyboardType: 'email-address', autoCapitalize: 'none' }],
  ] },
];
const KEYS = ['date_of_birth', ...GROUPS.flatMap((g) => g.fields.map(([k]) => k))];

/** 2012-05-14 → 05/14/2012 */
const toUs = (iso?: string) => {
  const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[2]}/${m[3]}/${m[1]}` : '';
};
/** What they type → 05/14/2012 as they go. */
const maskDate = (v: string) => {
  const d = v.replace(/\D/g, '').slice(0, 8);
  return [d.slice(0, 2), d.slice(2, 4), d.slice(4)].filter(Boolean).join('/');
};
/** 05/14/2012 → 2012-05-14, '' when blank, null when not a real date. */
const toIso = (us: string): string | null => {
  if (!us.trim()) return '';
  const m = us.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!m) return null;
  const [mm, dd, yyyy] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const d = new Date(Date.UTC(yyyy, mm - 1, dd));
  if (d.getUTCMonth() !== mm - 1 || d.getUTCDate() !== dd || yyyy < 1900 || d > new Date()) return null;
  return `${m[3]}-${m[1]}-${m[2]}`;
};

export default function ExhibitorEdit() {
  const { person } = useLocalSearchParams<{ person?: string }>();
  const qc = useQueryClient();
  const q = useProfile();
  const who = person ? (q.data?.people || []).find((p: any) => p.person_id === person) : null;
  const [form, setForm] = useState<Record<string, string> | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (form || q.isLoading) return;
    const start: Record<string, string> = {};
    for (const k of KEYS) start[k] = who?.profile?.[k] ? String(who.profile[k]) : '';
    start.date_of_birth = toUs(start.date_of_birth);
    setForm(start);
  }, [form, q.isLoading, who]);

  if (q.isLoading || !form) return <Loading />;
  if (person && !who) return <Screen><Notice tone="error">That exhibitor isn&apos;t on your account.</Notice></Screen>;
  const set = (k: string, v: string) => setForm((f) => ({ ...(f || {}), [k]: v }));
  const name = [who?.profile?.first_name, who?.profile?.last_name].filter(Boolean).join(' ');

  const save = async () => {
    setError('');
    if (!form.first_name?.trim() || !form.last_name?.trim()) return setError('Enter a first and last name.');
    const dob = toIso(form.date_of_birth || '');
    if (dob === null) return setError('Enter the date of birth as MM/DD/YYYY.');
    const exhibitor: Record<string, string> = { ...form, date_of_birth: dob };
    if (who?.dob_locked) delete exhibitor.date_of_birth;
    setBusy(true);
    try {
      await call('exhibitorPortal', { action: 'savePerson', person_id: who?.person_id, exhibitor });
      await Promise.all([qc.invalidateQueries({ queryKey: keys.profile }), qc.invalidateQueries({ queryKey: keys.account })]);
      router.back();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen footer={<Button title={who ? 'Save changes' : 'Add exhibitor'} icon={who ? 'checkmark' : 'person-add'} onPress={save} loading={busy} />}>
      <Stack.Screen options={{ title: who ? `Edit ${who.profile?.first_name || 'exhibitor'}` : 'Add an exhibitor' }} />
      <Muted>
        {who
          ? `Changes apply at every fair${who.fairs?.length ? ` (${who.fairs.map((f: any) => f.fair_name).join(', ')})` : ''} and to the name on ${name || 'their'} entries.`
          : "They'll be set up at every fair on your account, each giving its own exhibitor number."}
      </Muted>
      {GROUPS.map((g, gi) => (
        <Card key={g.title} style={{ gap: 12 }}>
          <Text style={{ fontSize: 16, fontFamily: fonts.heading, color: colors.navy }}>{g.title}</Text>
          {g.fields.map(([k, label, props]) => (
            <Field key={k} label={label} value={form[k] || ''} onChangeText={(v) => set(k, v)} autoCorrect={false} {...(props || {})} />
          ))}
          {gi === 0 ? (
            <Field label="Date of birth" value={form.date_of_birth || ''} onChangeText={(v) => set('date_of_birth', maskDate(v))}
              placeholder="MM/DD/YYYY" keyboardType="number-pad" maxLength={10} editable={!who?.dob_locked}
              hint={who?.dob_locked ? 'Checked in at a show, so only the show office can change this.' : 'Used for age groups and classes.'} />
          ) : null}
        </Card>
      ))}
      {error ? <Notice tone="error">{error}</Notice> : null}
    </Screen>
  );
}

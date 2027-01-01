import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Text } from 'react-native';

import { Button, Card, Field, Loading, Muted, Notice, Screen, SectionTitle } from '@/components/ui';
import { call, errorText } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { keys, useProfile } from '@/lib/data';
import { date } from '@/lib/format';
import { colors } from '@/lib/theme';
import { fonts } from '@/lib/fonts';

const FIELDS: [string, string, object?][] = [
  ['first_name', 'First name', { autoComplete: 'given-name' }],
  ['last_name', 'Last name', { autoComplete: 'family-name' }],
  ['phone', 'Phone', { keyboardType: 'phone-pad', autoComplete: 'tel' }],
  ['address', 'Street address', { autoComplete: 'street-address' }],
  ['city', 'City'],
  ['state', 'State', { autoCapitalize: 'characters' }],
  ['zip', 'ZIP', { keyboardType: 'number-pad', autoComplete: 'postal-code' }],
  ['county', 'County'],
  ['emergency_contact_name', 'Emergency contact'],
  ['emergency_contact_phone', 'Emergency contact phone', { keyboardType: 'phone-pad' }],
];

export default function Profile() {
  const qc = useQueryClient();
  const { refreshUser } = useAuth();
  const q = useProfile();
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [code, setCode] = useState('');
  const [claiming, setClaiming] = useState(false);
  const [claimMsg, setClaimMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  // A club leader added a student and sent the family a code: entering it
  // links the student to this account.
  const claim = async () => {
    setClaimMsg(null);
    setClaiming(true);
    try {
      const r = await call<{ exhibitor: { name: string }; fair: { name: string } | null }>('exhibitorPortal', { action: 'claimStudent', code });
      await Promise.all([qc.invalidateQueries({ queryKey: keys.profile }), qc.invalidateQueries({ queryKey: keys.account })]);
      setCode('');
      setClaimMsg({ tone: 'success', text: `${r.exhibitor.name}${r.fair ? ` at ${r.fair.name}` : ''} is now on your account.` });
    } catch (e) {
      setClaimMsg({ tone: 'error', text: errorText(e) });
    } finally {
      setClaiming(false);
    }
  };

  const form: Record<string, string> = Object.fromEntries(FIELDS.map(([k]) => [k, edits[k] ?? q.data?.account?.[k] ?? '']));

  const save = async () => {
    setMsg(null);
    setBusy(true);
    try {
      await call('exhibitorPortal', { action: 'saveAccount', account: form });
      await Promise.all([qc.invalidateQueries({ queryKey: keys.profile }), refreshUser().catch(() => null)]);
      setEdits({});
      setMsg({ tone: 'success', text: 'Saved.' });
    } catch (e) {
      setMsg({ tone: 'error', text: errorText(e) });
    } finally {
      setBusy(false);
    }
  };

  if (q.isLoading) return <Loading />;
  const people: any[] = q.data?.people || [];

  return (
    <Screen refreshing={q.isRefetching} onRefresh={() => q.refetch()}>
      <SectionTitle>Account holder</SectionTitle>
      <Card>
        <Muted>{q.data?.account?.email}</Muted>
        {FIELDS.map(([k, label, props]) => (
          <Field key={k} label={label} value={form[k] || ''} onChangeText={(v) => setEdits((f) => ({ ...f, [k]: v }))} {...(props || {})} />
        ))}
        {msg ? <Notice tone={msg.tone}>{msg.text}</Notice> : null}
        <Button title="Save" onPress={save} loading={busy} />
      </Card>

      <SectionTitle>Exhibitors on this account</SectionTitle>
      {!people.length ? <Muted>No exhibitors yet. Add one here, or one is set up the first time you enter a show.</Muted> : null}
      {people.map((p) => (
        <Card key={p.person_id}>
          <Text style={{ fontSize: 17, fontFamily: fonts.heading, color: colors.navy }}>
            {[p.profile?.first_name, p.profile?.last_name].filter(Boolean).join(' ') || 'Exhibitor'}
          </Text>
          <Muted>
            {[p.profile?.date_of_birth ? `Born ${date(p.profile.date_of_birth)}` : '', p.profile?.club, p.profile?.county].filter(Boolean).join(' · ')}
          </Muted>
          <Muted>{p.entry_count} {p.entry_count === 1 ? 'entry' : 'entries'}</Muted>
          <Text style={{ color: colors.brandBlue, fontFamily: fonts.bold, paddingTop: 4 }} accessibilityRole="button"
            onPress={() => router.push({ pathname: '/exhibitor-edit', params: { person: p.person_id } })}>
            Edit details ›
          </Text>
          {p.fairs.map((f: any) => (
            <Text key={f.exhibitor_id} style={{ color: colors.navy, fontFamily: fonts.bold, paddingTop: 4 }}
              onPress={() => router.push({ pathname: '/club/[id]', params: { id: f.exhibitor_id, org: f.organization_id } })}>
              {f.fair_name}{f.exhibitor_number ? ` (#${f.exhibitor_number})` : ''} · Club ›
            </Text>
          ))}
        </Card>
      ))}

      <Button title="Add an exhibitor" icon="person-add" variant="secondary" onPress={() => router.push('/exhibitor-edit')} />

      <SectionTitle>Have a code from a club leader?</SectionTitle>
      <Card>
        <Muted>If a leader added your child, enter the 8-character code from their email to see and manage their entries here.</Muted>
        <Field label="Code" value={code} onChangeText={(v) => setCode(v.toUpperCase())} autoCapitalize="characters" autoCorrect={false} maxLength={12} placeholder="ABCD1234" />
        {claimMsg ? <Notice tone={claimMsg.tone}>{claimMsg.text}</Notice> : null}
        <Button title="Add student" icon="person-add" onPress={claim} loading={claiming} disabled={code.replace(/[^A-Za-z0-9]/g, '').length < 8} />
      </Card>
      <Muted>Changes to an exhibitor update their entries and passes at every fair.</Muted>
    </Screen>
  );
}

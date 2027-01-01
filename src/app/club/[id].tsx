import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Text } from 'react-native';

import { Button, Card, ChoiceList, Loading, Muted, Notice, Screen, SectionTitle, Segmented } from '@/components/ui';
import { call, errorText } from '@/lib/api';
import { keys } from '@/lib/data';
import { colors } from '@/lib/theme';
import { fonts } from '@/lib/fonts';

type Share = 'none' | 'view' | 'manage';
type Sharing = { exhibitor: { id: string; name: string; club_id: string; club_share: Share }; club: { name: string; leaders: string[] } | null };
type Club = { id: string; name: string; type: string; county: string };

const SHARE: { value: Share; label: string; hint: string }[] = [
  { value: 'none', label: 'Nothing', hint: 'The club’s leaders don’t see this exhibitor’s entries.' },
  { value: 'view', label: 'See entries', hint: 'Leaders can see entries and results, but not change them.' },
  { value: 'manage', label: 'Manage', hint: 'Leaders can also enter shows and manage entries for this exhibitor.' },
];

// An exhibitor's club at one fair, picked from the fair's list, and what the
// club's leaders may do with their entries (as on the website).
export default function ClubPicker() {
  const { id, org } = useLocalSearchParams<{ id: string; org: string }>();
  const qc = useQueryClient();
  const sharing = useQuery({ queryKey: ['sharing', id], queryFn: () => call<Sharing>('exhibitorPortal', { action: 'sharing', exhibitor_id: id }) });
  const clubs = useQuery({
    queryKey: ['clubs', org], enabled: !!org,
    queryFn: async () => (await call<{ clubs: Club[] }>('exhibitorPortal', { action: 'clubs', organization_id: org })).clubs || [],
  });
  const [clubId, setClubId] = useState<string | null>(null);
  const [share, setShare] = useState<Share | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (sharing.isLoading || clubs.isLoading) return <Loading />;
  if (sharing.error) return <Screen><Notice tone="error">{errorText(sharing.error)}</Notice></Screen>;
  const ex = sharing.data!.exhibitor;
  const pickedClub = clubId ?? ex.club_id;
  const pickedShare: Share = share ?? (pickedClub && !ex.club_id ? 'view' : ex.club_share || 'none');
  const changed = pickedClub !== ex.club_id || pickedShare !== ex.club_share;
  const items: Club[] = [{ id: '', name: 'No club', type: '', county: '' }, ...(clubs.data || [])];

  const save = async () => {
    setError('');
    setBusy(true);
    try {
      await call('exhibitorPortal', { action: 'setClub', exhibitor_id: id, club_id: pickedClub, club_share: pickedClub ? pickedShare : undefined });
      await Promise.all([
        qc.invalidateQueries({ queryKey: keys.profile }),
        qc.invalidateQueries({ queryKey: ['sharing', id] }),
      ]);
      router.back();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <Text style={{ fontSize: 20, fontFamily: fonts.heading, color: colors.navy }}>{ex.name}</Text>
      {sharing.data?.club?.leaders.length ? <Muted>Leaders of {sharing.data.club.name}: {sharing.data.club.leaders.join(', ')}</Muted> : null}

      <SectionTitle>Club</SectionTitle>
      {clubs.error ? <Notice tone="error">{errorText(clubs.error)}</Notice> : null}
      <ChoiceList items={items} selected={pickedClub} keyOf={(c) => c.id || 'none'} label={(c) => c.name}
        sub={(c) => (c.id ? [c.type && c.type !== 'other' ? c.type.toUpperCase() : '', c.county].filter(Boolean).join(' · ') || undefined : undefined)}
        onSelect={(c) => { setClubId(c.id); if (!c.id) setShare(null); }} empty="This fair hasn't listed its clubs yet." />
      <Muted style={{ fontSize: 13 }}>Don&apos;t see your club? Ask the fair office to add it.</Muted>

      {pickedClub ? (
        <>
          <SectionTitle>What the club&apos;s leaders can do</SectionTitle>
          <Segmented value={pickedShare} onChange={setShare} options={SHARE.map(({ value, label }) => ({ value, label }))} />
          <Card><Muted>{SHARE.find((x) => x.value === pickedShare)?.hint}</Muted></Card>
        </>
      ) : null}

      {error ? <Notice tone="error">{error}</Notice> : null}
      <Button title="Save" onPress={save} disabled={!changed} loading={busy} />
    </Screen>
  );
}

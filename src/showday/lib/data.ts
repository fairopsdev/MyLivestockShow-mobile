import { useQuery } from '@tanstack/react-query';

import { call } from '@/lib/api';
import type { ClassOption, Fair, Ring, Roster, Show } from './types';

// Everything Show Day reads, through react-query so screens refresh together
// after a change. Ring screens poll so several stewards stay in step.

// Prefixed with 'showday' so these never share a cache entry with the exhibitor screens.
export const keys = {
  fairs: ['showday', 'fairs'] as const,
  shows: (org: string) => ['showday', 'shows', org] as const,
  ring: (org: string, ring: string) => ['showday', 'ring', org, ring] as const,
  classes: (org: string, show: string) => ['showday', 'classes', org, show] as const,
  roster: (org: string, cls: string) => ['showday', 'roster', org, cls] as const,
};

export const useFairs = (enabled = true) =>
  useQuery({ queryKey: keys.fairs, enabled, queryFn: () => call<{ fairs: Fair[] }>('showDay', { action: 'fairs' }) });

/** Whether this account can run Show Day at any fair (used to show the entry point on the Me tab). Exhibitors have none, so it stays quiet for them. */
export const useShowDayFairs = (enabled = true) =>
  useQuery({ queryKey: keys.fairs, enabled, retry: false, queryFn: () => call<{ fairs: Fair[] }>('showDay', { action: 'fairs' }) });

export const useShows = (org?: string) =>
  useQuery({
    queryKey: keys.shows(org || ''),
    enabled: !!org,
    refetchInterval: 30_000,
    queryFn: async () => (await call<{ shows: Show[] }>('showDay', { action: 'shows', organization_id: org })).shows,
  });

export const useRing = (org?: string, ring?: string) =>
  useQuery({
    queryKey: keys.ring(org || '', ring || ''),
    enabled: !!org && !!ring,
    refetchInterval: 10_000,
    queryFn: async () => (await call<{ ring: Ring }>('showDay', { action: 'ring', organization_id: org, ring_id: ring })).ring,
  });

export const useClasses = (org?: string, show?: string, enabled = true) =>
  useQuery({
    queryKey: keys.classes(org || '', show || ''),
    enabled: enabled && !!org && !!show,
    queryFn: async () => (await call<{ classes: ClassOption[] }>('showDay', { action: 'classes', organization_id: org, show_id: show })).classes,
  });

export const useRoster = (org?: string, cls?: string) =>
  useQuery({
    queryKey: keys.roster(org || '', cls || ''),
    enabled: !!org && !!cls,
    refetchInterval: 15_000,
    queryFn: () => call<Roster>('showDay', { action: 'roster', organization_id: org, class_id: cls }),
  });

/** Move the ring: start_class { classId? } | complete_class | pause | resume. */
export const ringAction = (org: string, ringId: string, action: string, extra: Record<string, unknown> = {}) =>
  call('ringControl', { action, organization_id: org, ringId, ...extra });

/** At the gate: check_in | undo_check_in | scratch { reason }. */
export const gateAction = (org: string, entryId: string, action: string, extra: Record<string, unknown> = {}) =>
  call('checkInEntry', { action, organization_id: org, entryId, ...extra });

/** Turn exhibitors' phone notifications for a show on or off. */
export const setShowNotifications = (org: string, showId: string, enabled: boolean) =>
  call<{ show_id: string; notifications: boolean }>('showDay', { action: 'setNotifications', organization_id: org, show_id: showId, enabled });

// ---- Class breaks (Class Builder). Entry staff only: the server checks Entry access. ----

export type Department = { id: string; name: string; species: string };

/** The departments of a show, with their ids (the Class Builder works per department). */
export const useDepartments = (org?: string, showId?: string) =>
  useQuery({
    queryKey: ['showday', 'departments', org || '', showId || ''],
    enabled: !!org && !!showId,
    retry: false,
    queryFn: async () => (await call<{ departments: Department[] }>('showDay', { action: 'departments', organization_id: org, show_id: showId })).departments,
  });

/** Any Class Builder action (load, preview_*, apply, undo, recalculate, ...). */
export const breakCall = <T = any>(org: string, payload: Record<string, unknown>) =>
  call<T>('classBuilder', { organization_id: org, ...payload });

/** A department's entries, classes and recent class-break runs. */
export const useBreakLoad = (org?: string, showId?: string, deptId?: string) =>
  useQuery({
    queryKey: ['showday', 'breaks', org || '', showId || '', deptId || ''],
    enabled: !!org && !!showId && !!deptId,
    retry: false,
    queryFn: () => breakCall(org as string, { action: 'load', show_id: showId, department_id: deptId }),
  });

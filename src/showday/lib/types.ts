export type Role = 'admin' | 'staff' | 'steward' | 'support';
export type Fair = { id: string; name: string; logo_url: string; primary_color: string; role: Role };

export type QueueItem = {
  class_id: string;
  class_name: string;
  division_name: string;
  department_name: string;
  state: 'queued' | 'calling' | 'done';
  entry_count: number | null;
  started_at: string | null;
  finished_at: string | null;
  placed?: number;
  posted?: boolean;
};

export type Ring = {
  id: string;
  show_id: string;
  name: string;
  status: 'idle' | 'running' | 'paused' | 'done';
  current_class_id: string | null;
  current_class_name: string | null;
  current_started_at: string | null;
  updated_by: string | null;
  updated_date: string | null;
  queue: QueueItem[];
  /** Exhibitors get phone notifications for this ring's show (in the ring, on deck, results). */
  notifications?: boolean;
};

export type Show = { id: string; name: string; status: string; start_date: string | null; end_date: string | null; notifications?: boolean; rings: Ring[] };

export type AwardDef = { key: string; label: string; type: 'champion' | 'reserve_champion' | 'placing' | 'custom'; rank: number | null };

export type RosterEntry = {
  id: string;
  entry_number: string | number | null;
  exhibitor_name: string;
  animal_name: string;
  status: string;
  checked_in: boolean;
  scratched: boolean;
  placing: number | null;
  ribbon_group: 'blue' | 'red' | 'white' | null;
  award: string;
  is_champion: boolean;
  champion_type: string | null;
};

export type Roster = {
  class: { id: string; name: string; class_number: number | null; judging_method: 'placing' | 'danish'; awards: AwardDef[]; awards_allow_multiple: boolean };
  entries: RosterEntry[];
  awards: Record<string, string>;
  progress: { total: number; placed: number; published: boolean; has_draft: boolean };
};

export type ClassOption = { id: string; name: string; class_number: number | null; department_name: string; division_name: string };

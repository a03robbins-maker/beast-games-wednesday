export type Profile = {
  id: string;
  email: string;
  display_name: string | null;
  is_admin: boolean;
  created_at: string;
  avatar_url: string | null;
  photo_approved: boolean;
  removed_at?: string | null;
};

export type WatchEvent = {
  id: string;
  title: string;
  starts_at: string;
  location: string | null;
  notes: string | null;
  host_id: string | null;
  host_name: string | null;
  cancelled?: boolean;
};

export type Episode = {
  id: string;
  number: number;
  title: string;
  description: string | null;
  event_id: string | null;
  release_at?: string | null;
};

export type Rsvp = "going" | "maybe" | "not_going";

export type Attendance = {
  event_id: string;
  user_id: string;
  rsvp: Rsvp;
  attended: boolean;
  bringing: "yes" | "no" | null;
  brought_snacks?: boolean;
  snack: string | null;
};

export type Settings = {
  champion_locks_at: string;
  trailer_url: string | null;
  winner_contestant_id: string | null;
  winner_declared_at: string | null;
  allowance_pct?: number;
  attendance_bonus?: number;
  snack_bonus?: number;
  allowance_cap?: number;
  wager_min?: number;
  wager_max?: number;
  wager_step?: number;
  bailout_floor?: number;
  transfer_limit?: number;
  published_through?: number;
  /** "We've watched through Episode N": nothing past it is entered, approved or written about. */
  watched_through?: number;
  break_starts_at?: string | null;
  break_ends_at?: string | null;
  break_back_at?: string | null;
  break_label?: string | null;
};

export type Contestant = {
  id: string;
  number: number | null;
  name: string;
  photo_url: string | null;
  eliminated: boolean;
  eliminated_at: string | null;
  country?: string | null;
  country_code?: string | null;
  status?: "active" | "eliminated" | "winner";
  eliminated_episode?: number | null;
  finish_position?: number | null;
  source?: string | null;
  updated_at?: string;
  player_name?: string | null;
  name_source?: "unverified" | "admin" | null;
  exit_reason?: "eliminated" | "quit" | "medical" | null;
};

export type GoingHomeBet = {
  id: string;
  round_id: string;
  user_id: string;
  contestant_id: string;
  wager: number;
  outcome: "won" | "lost" | "void" | null;
  payout: number | null;
  created_at: string;
};

export type Question = {
  id: string;
  event_id: string | null;
  round_id?: string | null;
  prompt: string;
  options: string[];
  locks_at: string;
  status: "open" | "resolved" | "void";
  correct_option: number | null;
  resolved_at: string | null;
  created_at: string;
};

export type Prediction = {
  id: string;
  question_id: string;
  user_id: string;
  option_index: number;
  wager: number;
  outcome: "won" | "lost" | "void" | null;
  updated_at: string;
};

export type LedgerRow = {
  id: number;
  user_id: string;
  amount: number;
  kind: "start" | "prediction" | "champion" | "bailout" | "adjustment" | "survival" | "jackpot" | "transfer" | "attendance" | "snacks" | "going_home";
  ref: string;
  note: string | null;
  created_by: string | null;
  created_at: string;
};

export type Wallet = { balance: number; pending: number; available: number };

export type Round = {
  id: string;
  name: string;
  event_id: string | null;
  episodes: number[];
  opens_at: string | null;
  closes_at: string | null;
  paused: boolean;
  survival_enabled: boolean;
  practice?: boolean;
  is_finale?: boolean;
  reminded_at?: string | null;
  practice_out?: string[] | null;
  allowance_pct: number;
  allowance_cap: number;
  wager_min: number;
  wager_max: number;
  wager_step: number;
  status: "open" | "settled" | "void";
  settled_at: string | null;
  created_at: string;
};

export type MyRound = { accepting: boolean; allowance: number; spent: number; available: number; bailout: number; bets: number };

export type SurvivalBet = {
  id: string;
  round_id: string;
  user_id: string;
  contestant_id: string;
  wager: number;
  outcome: "won" | "lost" | "void" | null;
  created_at: string;
};

export type JackpotTier = { tier: number; title: string; amount: number; closes_at: string };

export type Ticket = { user_id: string; contestant_id: string; tier: number; title: string; jackpot: number; created_at: string };

export type Activity = { id: number; kind: string; user_id: string | null; body: string; created_at: string };

export type Journal = {
  id: string;
  round_id: string | null;
  headline: string;
  body: string;
  status: "draft" | "published";
  source: "ai" | "template" | "manual";
  stats: unknown;
  created_at: string;
  updated_at: string;
  published_at: string | null;
};

export type StagedResult = {
  contestant_id: string;
  eliminated_episode: number | null;
  finish_position: number | null;
  is_winner: boolean;
  source: string | null;
  updated_at: string;
  exit_reason?: "eliminated" | "quit" | "medical";
};

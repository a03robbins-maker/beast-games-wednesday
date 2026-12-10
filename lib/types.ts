export type Profile = {
  id: string;
  email: string;
  display_name: string | null;
  is_admin: boolean;
  created_at: string;
  avatar_url: string | null;
  photo_approved: boolean;
};

export type WatchEvent = {
  id: string;
  title: string;
  starts_at: string;
  location: string | null;
  notes: string | null;
  host_id: string | null;
  host_name: string | null;
};

export type Episode = {
  id: string;
  number: number;
  title: string;
  description: string | null;
  event_id: string | null;
};

export type Rsvp = "going" | "maybe" | "not_going";

export type Attendance = {
  event_id: string;
  user_id: string;
  rsvp: Rsvp;
  attended: boolean;
  bringing: "yes" | "no" | null;
  snack: string | null;
};

export type Settings = {
  champion_locks_at: string;
  trailer_url: string | null;
  winner_contestant_id: string | null;
  winner_declared_at: string | null;
};

export type Contestant = {
  id: string;
  number: number;
  name: string;
  photo_url: string | null;
  eliminated: boolean;
  eliminated_at: string | null;
};

export type Question = {
  id: string;
  event_id: string | null;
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
  wager: 50 | 100 | 250;
  outcome: "won" | "lost" | "void" | null;
  updated_at: string;
};

export type LedgerRow = {
  id: number;
  user_id: string;
  amount: number;
  kind: "start" | "prediction" | "champion" | "bailout" | "adjustment";
  ref: string;
  note: string | null;
  created_by: string | null;
  created_at: string;
};

export type Wallet = { balance: number; pending: number; available: number };

export type Profile = {
  id: string;
  email: string;
  display_name: string | null;
  is_admin: boolean;
  created_at: string;
};

export type WatchEvent = {
  id: string;
  title: string;
  starts_at: string;
  location: string | null;
  notes: string | null;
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
};

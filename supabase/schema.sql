-- Beast Games Wednesday — database schema
-- Run this whole file once in Supabase: Dashboard → SQL Editor → New query → paste → Run.
-- It is safe to re-run: every statement is idempotent.

-- ─────────────────────────────────────────────────────────────
-- Profiles: one row per signed-in user
-- ─────────────────────────────────────────────────────────────
create table if not exists public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  email        text not null,
  display_name text,
  is_admin     boolean not null default false,
  created_at   timestamptz not null default now()
);

-- Creates the profile automatically the first time someone signs in
-- (Supabase inserts into auth.users when a magic link is first used).
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, email, display_name)
  values (new.id, new.email, split_part(new.email, '@', 1))
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Backfill profiles for anyone who signed up before this schema existed.
insert into public.profiles (id, email, display_name)
select id, email, split_part(email, '@', 1) from auth.users
on conflict (id) do nothing;

-- Admin check used by every policy below. SECURITY DEFINER so it can read
-- profiles without recursing through the profiles policies.
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer set search_path = ''
as $$
  select coalesce(
    (select is_admin from public.profiles where id = (select auth.uid())),
    false
  );
$$;

-- ─────────────────────────────────────────────────────────────
-- Watch nights, episodes, RSVPs/attendance, feedback
-- ─────────────────────────────────────────────────────────────
create table if not exists public.events (
  id         uuid primary key default gen_random_uuid(),
  title      text not null,
  starts_at  timestamptz not null,
  location   text,
  notes      text,
  created_at timestamptz not null default now()
);

create table if not exists public.episodes (
  id          uuid primary key default gen_random_uuid(),
  number      int not null unique check (number > 0),
  title       text not null,
  description text,
  event_id    uuid references public.events (id) on delete set null,
  created_at  timestamptz not null default now()
);

create table if not exists public.attendance (
  event_id   uuid not null references public.events (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  rsvp       text not null default 'going' check (rsvp in ('going', 'maybe', 'not_going')),
  attended   boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (event_id, user_id)
);

create table if not exists public.feedback (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  event_id   uuid references public.events (id) on delete set null,
  rating     int check (rating between 1 and 5),
  message    text not null check (char_length(message) between 1 and 2000),
  created_at timestamptz not null default now()
);

-- ─────────────────────────────────────────────────────────────
-- Row-level security
-- ─────────────────────────────────────────────────────────────
alter table public.profiles   enable row level security;
alter table public.events     enable row level security;
alter table public.episodes   enable row level security;
alter table public.attendance enable row level security;
alter table public.feedback   enable row level security;

-- Profiles: signed-in members can see each other (names on the RSVP list);
-- you may edit only your own display name; only admins change is_admin.
drop policy if exists "profiles: members read" on public.profiles;
create policy "profiles: members read" on public.profiles
  for select to authenticated using (true);

-- Fallback for the app's sign-in callback: a member may create only their own
-- profile, and never as an admin.
drop policy if exists "profiles: insert own" on public.profiles;
create policy "profiles: insert own" on public.profiles
  for insert to authenticated
  with check (id = (select auth.uid()) and is_admin = false);

drop policy if exists "profiles: update own" on public.profiles;
create policy "profiles: update own" on public.profiles
  for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- Column privileges: members can only ever write display_name. is_admin is
-- changed only by public.set_admin() below (admins only) or the SQL Editor.
revoke update on public.profiles from authenticated, anon;
grant update (display_name) on public.profiles to authenticated;

-- Events & episodes: anyone may read; admins write.
drop policy if exists "events: public read" on public.events;
create policy "events: public read" on public.events for select using (true);
drop policy if exists "events: admin write" on public.events;
create policy "events: admin write" on public.events
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "episodes: public read" on public.episodes;
create policy "episodes: public read" on public.episodes for select using (true);
drop policy if exists "episodes: admin write" on public.episodes;
create policy "episodes: admin write" on public.episodes
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- Attendance: members read all RSVPs and manage their own RSVP, but cannot
-- mark themselves attended; admins manage everything.
drop policy if exists "attendance: members read" on public.attendance;
create policy "attendance: members read" on public.attendance
  for select to authenticated using (true);

drop policy if exists "attendance: rsvp own" on public.attendance;
create policy "attendance: rsvp own" on public.attendance
  for insert to authenticated
  with check (user_id = (select auth.uid()) and attended = false);

drop policy if exists "attendance: update own rsvp" on public.attendance;
create policy "attendance: update own rsvp" on public.attendance
  for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

drop policy if exists "attendance: admin all" on public.attendance;
create policy "attendance: admin all" on public.attendance
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- Members may change only their RSVP column; the attended flag is written
-- only through public.set_attended() below (admins only).
revoke update on public.attendance from authenticated, anon;
grant update (rsvp, updated_at) on public.attendance to authenticated;

-- Feedback: members insert feedback as themselves and read their own;
-- admins read all.
drop policy if exists "feedback: insert own" on public.feedback;
create policy "feedback: insert own" on public.feedback
  for insert to authenticated with check (user_id = (select auth.uid()));

drop policy if exists "feedback: read own or admin" on public.feedback;
create policy "feedback: read own or admin" on public.feedback
  for select to authenticated
  using (user_id = (select auth.uid()) or public.is_admin());

drop policy if exists "feedback: admin delete" on public.feedback;
create policy "feedback: admin delete" on public.feedback
  for delete to authenticated using (public.is_admin());

-- ─────────────────────────────────────────────────────────────
-- Admin-only functions (they check is_admin() themselves)
-- ─────────────────────────────────────────────────────────────
create or replace function public.set_admin(target uuid, make_admin boolean)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  if target = (select auth.uid()) and not make_admin then
    raise exception 'you cannot remove your own admin access';
  end if;
  update public.profiles set is_admin = make_admin where id = target;
end;
$$;

create or replace function public.set_attended(p_event uuid, p_user uuid, p_attended boolean)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'admins only' using errcode = '42501';
  end if;
  insert into public.attendance (event_id, user_id, rsvp, attended, updated_at)
  values (p_event, p_user, 'going', p_attended, now())
  on conflict (event_id, user_id)
  do update set attended = excluded.attended, updated_at = now();
end;
$$;

revoke execute on function public.set_admin(uuid, boolean) from public, anon;
revoke execute on function public.set_attended(uuid, uuid, boolean) from public, anon;
grant execute on function public.set_admin(uuid, boolean) to authenticated;
grant execute on function public.set_attended(uuid, uuid, boolean) to authenticated;

-- ─────────────────────────────────────────────────────────────
-- Seed: the five Wednesday watch nights, 7:00 PM US Eastern.
-- Change the time zone below if you're elsewhere, before running.
-- ─────────────────────────────────────────────────────────────
insert into public.events (title, starts_at, location)
select v.title, v.starts_at::timestamptz, 'TBD'
from (values
  ('Watch Night 1', '2026-12-16 19:00 America/New_York'),
  ('Watch Night 2', '2026-12-23 19:00 America/New_York'),
  ('Watch Night 3', '2026-12-30 19:00 America/New_York'),
  ('Watch Night 4', '2027-01-06 19:00 America/New_York'),
  ('Watch Night 5', '2027-01-13 19:00 America/New_York')
) as v (title, starts_at)
where not exists (select 1 from public.events);

-- Beast Games Wednesday — migration 002: the season expansion
-- Beast Bucks, weekly predictions, champion picks, Watch Party HQ, announcements.
--
-- Run once in Supabase → SQL Editor → New query → paste → Run, AFTER schema.sql.
-- Additive only: nothing is dropped and no existing rows are deleted. Safe to re-run.
--
-- Money rules (all enforced in this file, never in the browser):
--   • Every balance is the sum of an append-only ledger. Nobody can insert,
--     edit or delete ledger rows directly; only the functions below write it.
--   • Each ledger row has a unique (user, kind, ref), so the same prediction,
--     champion bonus or weekly bailout can never be paid twice.
--   • A wager only becomes a ledger row when an admin settles the question.
--     Until then it is "pending" and is subtracted from the available balance.

-- ─────────────────────────────────────────────────────────────
-- Profiles: photos
-- ─────────────────────────────────────────────────────────────
alter table public.profiles add column if not exists avatar_url text
  check (avatar_url is null or avatar_url like '%/storage/v1/object/public/photos/avatars/%');
-- Faces only float on the public homepage after an admin approves them.
alter table public.profiles add column if not exists photo_approved boolean not null default false;

grant update (display_name, avatar_url) on public.profiles to authenticated;

-- A new photo needs approval again before it appears on the public homepage.
create or replace function public.reset_photo_approval()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.avatar_url is distinct from old.avatar_url then
    new.photo_approved := false;
  end if;
  return new;
end;
$$;
drop trigger if exists profiles_reset_photo_approval on public.profiles;
create trigger profiles_reset_photo_approval
  before update of avatar_url on public.profiles
  for each row execute function public.reset_photo_approval();

-- ─────────────────────────────────────────────────────────────
-- Watch parties: hosts, private address, snacks, host volunteers
-- ─────────────────────────────────────────────────────────────
alter table public.events add column if not exists host_id uuid
  references public.profiles (id) on delete set null;
alter table public.events add column if not exists host_name text;

-- Rename only the original seeded titles; anything you already renamed is kept.
update public.events set title = case title
    when 'Watch Night 1' then 'Premiere Night'
    when 'Watch Night 2' then 'Week 2'
    when 'Watch Night 3' then 'Week 3'
    when 'Watch Night 4' then 'Week 4'
    when 'Watch Night 5' then 'Grand Finale'
  end
where title in ('Watch Night 1', 'Watch Night 2', 'Watch Night 3', 'Watch Night 4', 'Watch Night 5');

-- The host's address lives in its own table so it is never readable by
-- signed-out visitors (events themselves are public).
create table if not exists public.event_private (
  event_id   uuid primary key references public.events (id) on delete cascade,
  address    text check (char_length(address) <= 300),
  updated_at timestamptz not null default now()
);

alter table public.attendance add column if not exists bringing text
  check (bringing in ('yes', 'no'));
alter table public.attendance add column if not exists snack text
  check (char_length(snack) <= 80);
grant update (rsvp, updated_at, bringing, snack) on public.attendance to authenticated;

create table if not exists public.host_volunteers (
  event_id   uuid not null references public.events (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (event_id, user_id)
);

-- ─────────────────────────────────────────────────────────────
-- Season settings (one row)
-- ─────────────────────────────────────────────────────────────
create table if not exists public.season_settings (
  id                   int primary key default 1 check (id = 1),
  champion_locks_at    timestamptz not null default '2026-12-23 18:00 America/Chicago',
  trailer_url          text check (trailer_url is null or trailer_url ~ '^https://'),
  winner_contestant_id uuid,
  winner_declared_at   timestamptz,
  updated_at           timestamptz not null default now()
);
insert into public.season_settings (id) values (1) on conflict (id) do nothing;

-- ─────────────────────────────────────────────────────────────
-- Contestants & champion picks
-- ─────────────────────────────────────────────────────────────
create table if not exists public.contestants (
  id            uuid primary key default gen_random_uuid(),
  number        int not null unique check (number between 1 and 9999),
  name          text not null check (char_length(name) between 1 and 80),
  photo_url     text,
  eliminated    boolean not null default false,
  eliminated_at timestamptz,
  created_at    timestamptz not null default now()
);

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'season_settings_winner_fk') then
    alter table public.season_settings add constraint season_settings_winner_fk
      foreign key (winner_contestant_id) references public.contestants (id) on delete restrict;
  end if;
end;
$$;

create table if not exists public.champion_picks (
  user_id       uuid primary key references public.profiles (id) on delete cascade,
  -- restrict: a contestant someone picked cannot be deleted by accident
  contestant_id uuid not null references public.contestants (id) on delete restrict,
  updated_at    timestamptz not null default now()
);

-- ─────────────────────────────────────────────────────────────
-- Weekly predictions
-- ─────────────────────────────────────────────────────────────
create table if not exists public.questions (
  id             uuid primary key default gen_random_uuid(),
  event_id       uuid references public.events (id) on delete set null,
  prompt         text not null check (char_length(prompt) between 3 and 200),
  options        text[] not null check (array_length(options, 1) between 2 and 6),
  locks_at       timestamptz not null,
  status         text not null default 'open' check (status in ('open', 'resolved', 'void')),
  correct_option int,
  resolved_at    timestamptz,
  created_at     timestamptz not null default now()
);

create table if not exists public.predictions (
  id           uuid primary key default gen_random_uuid(),
  question_id  uuid not null references public.questions (id) on delete restrict,
  user_id      uuid not null references public.profiles (id) on delete cascade,
  option_index int not null check (option_index >= 0),
  wager        int not null check (wager in (50, 100, 250)),
  outcome      text check (outcome in ('won', 'lost', 'void')),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (question_id, user_id)
);

-- ─────────────────────────────────────────────────────────────
-- The Beast Bucks ledger (append-only)
-- ─────────────────────────────────────────────────────────────
create table if not exists public.ledger (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  amount     int not null check (amount <> 0),
  kind       text not null check (kind in ('start', 'prediction', 'champion', 'bailout', 'adjustment')),
  ref        text not null,
  note       text,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (user_id, kind, ref)
);
create index if not exists ledger_user_idx on public.ledger (user_id);

create table if not exists public.announcements (
  id         uuid primary key default gen_random_uuid(),
  body       text not null check (char_length(body) between 1 and 200),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

-- ─────────────────────────────────────────────────────────────
-- Row-level security for the new tables
-- ─────────────────────────────────────────────────────────────
alter table public.event_private   enable row level security;
alter table public.host_volunteers enable row level security;
alter table public.season_settings enable row level security;
alter table public.contestants     enable row level security;
alter table public.champion_picks  enable row level security;
alter table public.questions       enable row level security;
alter table public.predictions     enable row level security;
alter table public.ledger          enable row level security;
alter table public.announcements   enable row level security;

-- Address: signed-in members only.
drop policy if exists "event_private: members read" on public.event_private;
create policy "event_private: members read" on public.event_private
  for select to authenticated using (true);
drop policy if exists "event_private: admin write" on public.event_private;
create policy "event_private: admin write" on public.event_private
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- Host volunteers: members see the list and add/remove only themselves.
drop policy if exists "host_volunteers: members read" on public.host_volunteers;
create policy "host_volunteers: members read" on public.host_volunteers
  for select to authenticated using (true);
drop policy if exists "host_volunteers: add self" on public.host_volunteers;
create policy "host_volunteers: add self" on public.host_volunteers
  for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "host_volunteers: remove self or admin" on public.host_volunteers;
create policy "host_volunteers: remove self or admin" on public.host_volunteers
  for delete to authenticated using (user_id = (select auth.uid()) or public.is_admin());

-- Settings: anyone reads (deadline, trailer); admins change only the deadline
-- and trailer. The winner is set only by declare_champion().
drop policy if exists "season_settings: public read" on public.season_settings;
create policy "season_settings: public read" on public.season_settings for select using (true);
drop policy if exists "season_settings: admin update" on public.season_settings;
create policy "season_settings: admin update" on public.season_settings
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
revoke insert, update, delete on public.season_settings from authenticated, anon;
grant update (champion_locks_at, trailer_url, updated_at) on public.season_settings to authenticated;

-- Contestants: members read; admins manage.
drop policy if exists "contestants: members read" on public.contestants;
create policy "contestants: members read" on public.contestants
  for select to authenticated using (true);
drop policy if exists "contestants: admin write" on public.contestants;
create policy "contestants: admin write" on public.contestants
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- Champion picks: your own pick always; everyone's after the deadline.
-- Written only through pick_champion().
drop policy if exists "champion_picks: read" on public.champion_picks;
create policy "champion_picks: read" on public.champion_picks
  for select to authenticated using (
    user_id = (select auth.uid())
    or public.is_admin()
    or now() >= (select champion_locks_at from public.season_settings where id = 1)
  );
revoke insert, update, delete on public.champion_picks from authenticated, anon;

-- Questions: members read; admins create, edit wording/deadline, delete unused.
-- Settling happens only through resolve_question().
drop policy if exists "questions: members read" on public.questions;
create policy "questions: members read" on public.questions
  for select to authenticated using (true);
drop policy if exists "questions: admin insert" on public.questions;
create policy "questions: admin insert" on public.questions
  for insert to authenticated with check (public.is_admin() and status = 'open' and correct_option is null);
drop policy if exists "questions: admin update" on public.questions;
create policy "questions: admin update" on public.questions
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "questions: admin delete" on public.questions;
create policy "questions: admin delete" on public.questions
  for delete to authenticated using (public.is_admin());
revoke update on public.questions from authenticated, anon;
grant update (event_id, prompt, options, locks_at) on public.questions to authenticated;

-- Guard: once anyone has bet, the answers can't change underneath them, and a
-- settled question's deadline is frozen.
create or replace function public.guard_question_edit()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.options is distinct from old.options
     and exists (select 1 from public.predictions where question_id = old.id) then
    raise exception 'Answers are locked because members already placed predictions.';
  end if;
  if new.locks_at is distinct from old.locks_at and old.status <> 'open' then
    raise exception 'This question is already settled.';
  end if;
  return new;
end;
$$;
drop trigger if exists questions_guard_edit on public.questions;
create trigger questions_guard_edit before update on public.questions
  for each row execute function public.guard_question_edit();

-- Predictions: your own always; everyone's once that question has locked.
-- Written only through place_prediction() / withdraw_prediction().
drop policy if exists "predictions: read" on public.predictions;
create policy "predictions: read" on public.predictions
  for select to authenticated using (
    user_id = (select auth.uid())
    or public.is_admin()
    or now() >= (select q.locks_at from public.questions q where q.id = question_id)
  );
revoke insert, update, delete on public.predictions from authenticated, anon;

-- Ledger: you see your own history; admins see everything. Nobody writes directly.
drop policy if exists "ledger: read own or admin" on public.ledger;
create policy "ledger: read own or admin" on public.ledger
  for select to authenticated using (user_id = (select auth.uid()) or public.is_admin());
revoke insert, update, delete on public.ledger from authenticated, anon;

-- Announcements: members read; admins write.
drop policy if exists "announcements: members read" on public.announcements;
create policy "announcements: members read" on public.announcements
  for select to authenticated using (true);
drop policy if exists "announcements: admin write" on public.announcements;
create policy "announcements: admin write" on public.announcements
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- ─────────────────────────────────────────────────────────────
-- Starting fortune: 1,000 BB for every member, exactly once
-- ─────────────────────────────────────────────────────────────
create or replace function public.grant_starting_fortune()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.ledger (user_id, amount, kind, ref, note)
  values (new.id, 1000, 'start', 'start', 'Starting fortune')
  on conflict (user_id, kind, ref) do nothing;
  return new;
end;
$$;
drop trigger if exists profiles_starting_fortune on public.profiles;
create trigger profiles_starting_fortune
  after insert on public.profiles
  for each row execute function public.grant_starting_fortune();

-- Members who joined before this migration get theirs now.
insert into public.ledger (user_id, amount, kind, ref, note)
select id, 1000, 'start', 'start', 'Starting fortune' from public.profiles
on conflict (user_id, kind, ref) do nothing;

-- ─────────────────────────────────────────────────────────────
-- Money functions
-- ─────────────────────────────────────────────────────────────
create or replace function public.balance_of(p_user uuid)
returns int language sql stable security definer set search_path = '' as $$
  select coalesce(sum(amount), 0)::int from public.ledger where user_id = p_user;
$$;

create or replace function public.pending_stake(p_user uuid, p_except uuid default null)
returns int language sql stable security definer set search_path = '' as $$
  select coalesce(sum(p.wager), 0)::int
  from public.predictions p
  join public.questions q on q.id = p.question_id
  where p.user_id = p_user and q.status = 'open'
    and (p_except is null or p.question_id <> p_except);
$$;

-- Your own wallet.
create or replace function public.my_wallet()
returns table (balance int, pending int, available int)
language sql stable security definer set search_path = '' as $$
  select b, s, b - s
  from (select public.balance_of((select auth.uid())) as b,
               public.pending_stake((select auth.uid())) as s) w
  where (select auth.uid()) is not null;
$$;

create or replace function public.place_prediction(p_question uuid, p_option int, p_wager int)
returns int language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  q public.questions;
  available int;
begin
  if uid is null then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;
  -- One wager at a time per member, so the same Beast Bucks can't be spent twice.
  perform 1 from public.profiles where id = uid for update;
  if not found then
    raise exception 'Profile not found.';
  end if;
  -- Share lock: settlement (which takes an update lock) waits for us and vice versa.
  select * into q from public.questions where id = p_question for share;
  if not found then
    raise exception 'Question not found.';
  end if;
  if q.status <> 'open' or now() >= q.locks_at then
    raise exception 'The markets are officially closed.';
  end if;
  if p_option is null or p_option < 0 or p_option >= array_length(q.options, 1) then
    raise exception 'Pick one of the answers.';
  end if;
  if p_wager is null or p_wager not in (50, 100, 250) then
    raise exception 'Wagers are 50, 100 or 250 BB.';
  end if;
  available := public.balance_of(uid) - public.pending_stake(uid, p_question);
  if p_wager > available then
    raise exception 'Insufficient Beast Bucks: % BB available.', greatest(available, 0);
  end if;

  insert into public.predictions (question_id, user_id, option_index, wager)
  values (p_question, uid, p_option, p_wager)
  on conflict (question_id, user_id)
  do update set option_index = excluded.option_index, wager = excluded.wager, updated_at = now();

  return available - p_wager;
end;
$$;

create or replace function public.withdraw_prediction(p_question uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  q public.questions;
begin
  if uid is null then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;
  perform 1 from public.profiles where id = uid for update;
  select * into q from public.questions where id = p_question for share;
  if not found or q.status <> 'open' or now() >= q.locks_at then
    raise exception 'The markets are officially closed.';
  end if;
  delete from public.predictions where question_id = p_question and user_id = uid;
end;
$$;

create or replace function public.pick_champion(p_contestant uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  locks timestamptz;
begin
  if uid is null then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;
  select champion_locks_at into locks from public.season_settings where id = 1;
  if now() >= locks then
    raise exception 'Champion picks are locked.';
  end if;
  if not exists (select 1 from public.contestants where id = p_contestant and not eliminated) then
    raise exception 'That contestant is not available.';
  end if;
  insert into public.champion_picks (user_id, contestant_id) values (uid, p_contestant)
  on conflict (user_id) do update set contestant_id = excluded.contestant_id, updated_at = now();
end;
$$;

-- Emergency bailout: anyone at 0 BB or less with nothing pending gets 100 BB,
-- at most once per week (Central Time, ISO week).
create or replace function public.grant_bailouts()
returns int language plpgsql security definer set search_path = '' as $$
declare
  week_ref text := to_char(now() at time zone 'America/Chicago', 'IYYY-"W"IW');
  n int;
begin
  insert into public.ledger (user_id, amount, kind, ref, note)
  select p.id, 100, 'bailout', week_ref, 'Emergency bailout'
  from public.profiles p
  where public.balance_of(p.id) <= 0 and public.pending_stake(p.id) = 0
  on conflict (user_id, kind, ref) do nothing;
  get diagnostics n = row_count;
  return n;
end;
$$;

-- Settle a question. p_correct is the index of the right answer; null voids
-- the question (nobody wins or loses). Can only ever run once per question.
create or replace function public.resolve_question(p_question uuid, p_correct int)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  q public.questions;
  won int := 0;
  lost int := 0;
  bailouts int;
begin
  if not public.is_admin() then
    raise exception 'Admins only.' using errcode = '42501';
  end if;
  select * into q from public.questions where id = p_question for update;
  if not found then
    raise exception 'Question not found.';
  end if;
  if q.status <> 'open' then
    raise exception 'This question was already settled.';
  end if;
  if now() < q.locks_at then
    raise exception 'Predictions are still open. Settle it after the deadline.';
  end if;

  if p_correct is null then
    update public.predictions set outcome = 'void' where question_id = p_question;
    update public.questions set status = 'void', resolved_at = now() where id = p_question;
    return jsonb_build_object('won', 0, 'lost', 0, 'void', true, 'bailouts', 0);
  end if;

  if p_correct < 0 or p_correct >= array_length(q.options, 1) then
    raise exception 'Pick the correct answer.';
  end if;

  insert into public.ledger (user_id, amount, kind, ref, note)
  select p.user_id,
         case when p.option_index = p_correct then p.wager else -p.wager end,
         'prediction', p.id::text, left(q.prompt, 120)
  from public.predictions p
  where p.question_id = p_question
  on conflict (user_id, kind, ref) do nothing;

  update public.predictions
  set outcome = case when option_index = p_correct then 'won' else 'lost' end
  where question_id = p_question;

  select count(*) filter (where outcome = 'won'), count(*) filter (where outcome = 'lost')
  into won, lost from public.predictions where question_id = p_question;

  update public.questions
  set status = 'resolved', correct_option = p_correct, resolved_at = now()
  where id = p_question;

  bailouts := public.grant_bailouts();
  return jsonb_build_object('won', won, 'lost', lost, 'void', false, 'bailouts', bailouts);
end;
$$;

-- Declare the season champion and pay 1,000 BB to everyone who called it. Once only.
create or replace function public.declare_champion(p_contestant uuid)
returns int language plpgsql security definer set search_path = '' as $$
declare
  s public.season_settings;
  n int;
begin
  if not public.is_admin() then
    raise exception 'Admins only.' using errcode = '42501';
  end if;
  select * into s from public.season_settings where id = 1 for update;
  if s.winner_declared_at is not null then
    raise exception 'A champion has already been declared.';
  end if;
  if now() < s.champion_locks_at then
    raise exception 'Champion picks are still open.';
  end if;
  if not exists (select 1 from public.contestants where id = p_contestant) then
    raise exception 'Contestant not found.';
  end if;

  update public.season_settings
  set winner_contestant_id = p_contestant, winner_declared_at = now(), updated_at = now()
  where id = 1;

  insert into public.ledger (user_id, amount, kind, ref, note)
  select user_id, 1000, 'champion', 'season', 'Called the season champion'
  from public.champion_picks where contestant_id = p_contestant
  on conflict (user_id, kind, ref) do nothing;
  get diagnostics n = row_count;
  return n;
end;
$$;

-- Manual correction, always with a reason and who made it.
create or replace function public.admin_adjust(p_user uuid, p_amount int, p_note text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'Admins only.' using errcode = '42501';
  end if;
  if p_amount is null or p_amount = 0 or abs(p_amount) > 100000 then
    raise exception 'Enter an amount between -100000 and 100000 (not 0).';
  end if;
  if p_note is null or char_length(trim(p_note)) < 3 then
    raise exception 'Add a short reason for the audit trail.';
  end if;
  if not exists (select 1 from public.profiles where id = p_user) then
    raise exception 'Member not found.';
  end if;
  insert into public.ledger (user_id, amount, kind, ref, note, created_by)
  values (p_user, p_amount, 'adjustment', gen_random_uuid()::text, trim(p_note), (select auth.uid()));
end;
$$;

create or replace function public.set_photo_approved(p_user uuid, p_approved boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'Admins only.' using errcode = '42501';
  end if;
  update public.profiles set photo_approved = p_approved where id = p_user;
end;
$$;

-- Standings for signed-in members. The champion pick is only included once
-- picks have locked.
create or replace function public.leaderboard()
returns table (
  user_id uuid, display_name text, avatar_url text, joined_at timestamptz,
  balance int, balance_week_ago int, settled int, correct int, bailouts int,
  champion_id uuid
)
language sql stable security definer set search_path = '' as $$
  select
    p.id,
    coalesce(nullif(trim(p.display_name), ''), split_part(p.email, '@', 1)),
    p.avatar_url,
    p.created_at,
    coalesce((select sum(l.amount) from public.ledger l where l.user_id = p.id), 0)::int,
    coalesce((select sum(l.amount) from public.ledger l
              where l.user_id = p.id and l.created_at < now() - interval '7 days'), 0)::int,
    (select count(*) from public.predictions x where x.user_id = p.id and x.outcome in ('won', 'lost'))::int,
    (select count(*) from public.predictions x where x.user_id = p.id and x.outcome = 'won')::int,
    (select count(*) from public.ledger l where l.user_id = p.id and l.kind = 'bailout')::int,
    case when now() >= (select s.champion_locks_at from public.season_settings s where s.id = 1)
         then (select c.contestant_id from public.champion_picks c where c.user_id = p.id) end
  from public.profiles p
  where (select auth.uid()) is not null;
$$;

-- Approved photos only, with no names, for the public homepage.
create or replace function public.public_faces()
returns setof text language sql stable security definer set search_path = '' as $$
  select avatar_url from public.profiles
  where photo_approved and avatar_url is not null
  order by created_at
  limit 30;
$$;

-- Who may call what.
revoke execute on function public.balance_of(uuid) from public, anon, authenticated;
revoke execute on function public.pending_stake(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.grant_bailouts() from public, anon, authenticated;
revoke execute on function public.grant_starting_fortune() from public, anon, authenticated;

revoke execute on function public.my_wallet() from public, anon;
revoke execute on function public.place_prediction(uuid, int, int) from public, anon;
revoke execute on function public.withdraw_prediction(uuid) from public, anon;
revoke execute on function public.pick_champion(uuid) from public, anon;
revoke execute on function public.resolve_question(uuid, int) from public, anon;
revoke execute on function public.declare_champion(uuid) from public, anon;
revoke execute on function public.admin_adjust(uuid, int, text) from public, anon;
revoke execute on function public.set_photo_approved(uuid, boolean) from public, anon;
revoke execute on function public.leaderboard() from public, anon;
grant execute on function public.my_wallet() to authenticated;
grant execute on function public.place_prediction(uuid, int, int) to authenticated;
grant execute on function public.withdraw_prediction(uuid) to authenticated;
grant execute on function public.pick_champion(uuid) to authenticated;
grant execute on function public.resolve_question(uuid, int) to authenticated;
grant execute on function public.declare_champion(uuid) to authenticated;
grant execute on function public.admin_adjust(uuid, int, text) to authenticated;
grant execute on function public.set_photo_approved(uuid, boolean) to authenticated;
grant execute on function public.leaderboard() to authenticated;
grant execute on function public.public_faces() to anon, authenticated;

-- ─────────────────────────────────────────────────────────────
-- Photo storage: public bucket, members write only their own avatar folder,
-- admins write contestant photos.
-- ─────────────────────────────────────────────────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', true, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = true, file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "photos: members manage own avatar" on storage.objects;
create policy "photos: members manage own avatar" on storage.objects
  for all to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = 'avatars'
         and (storage.foldername(name))[2] = (select auth.uid())::text)
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = 'avatars'
              and (storage.foldername(name))[2] = (select auth.uid())::text);

drop policy if exists "photos: admins manage contestants" on storage.objects;
create policy "photos: admins manage contestants" on storage.objects
  for all to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = 'contestants' and public.is_admin())
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = 'contestants' and public.is_admin());

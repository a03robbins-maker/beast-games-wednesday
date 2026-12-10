-- ════════════════════════════════════════════════════════════════
-- Beast Games Wednesday · Migration 003: The Beast Bucks Economy
--
-- Mega Jackpot, betting rounds, survival bets, wager allowances,
-- Federal Reserve bailouts, BeastCredit history, BeastPay, activity
-- feed, spoiler-safe results approval, Beast Street Journal.
--
-- ADDITIVE AND SAFE TO RE-RUN. Nothing is deleted. Run after 002.
-- Every balance change still goes through the append-only ledger,
-- inside SECURITY DEFINER functions that take row locks.
-- ════════════════════════════════════════════════════════════════

-- ── Settings: defaults for FUTURE rounds ───────────────────────
alter table public.season_settings
  add column if not exists allowance_pct    int not null default 50   check (allowance_pct between 1 and 100),
  add column if not exists allowance_cap    int not null default 1500 check (allowance_cap between 50 and 100000),
  add column if not exists wager_min        int not null default 50   check (wager_min >= 1),
  add column if not exists wager_max        int not null default 500  check (wager_max >= 1),
  add column if not exists wager_step       int not null default 50   check (wager_step >= 1),
  add column if not exists bailout_floor    int not null default 100  check (bailout_floor between 0 and 10000),
  add column if not exists transfer_limit   int not null default 2    check (transfer_limit between 0 and 100),
  add column if not exists published_through int not null default 0;
revoke update on public.season_settings from authenticated;
grant update (champion_locks_at, trailer_url, updated_at, allowance_pct, allowance_cap,
              wager_min, wager_max, wager_step) on public.season_settings to authenticated;

-- ── Ledger kinds ───────────────────────────────────────────────
alter table public.ledger drop constraint if exists ledger_kind_check;
alter table public.ledger add constraint ledger_kind_check check (kind in
  ('start', 'prediction', 'champion', 'bailout', 'adjustment', 'survival', 'jackpot', 'transfer'));

-- ── Watch parties can be cancelled; episodes get official release times ──
alter table public.events   add column if not exists cancelled boolean not null default false;
alter table public.episodes add column if not exists release_at timestamptz;

-- ── Contestants: public, PUBLISHED status only ─────────────────
alter table public.contestants alter column number drop not null;
alter table public.contestants
  add column if not exists country            text check (char_length(country) <= 60),
  add column if not exists country_code       text check (country_code ~ '^[A-Z]{2}$'),
  add column if not exists status             text not null default 'active'
                                              check (status in ('active', 'eliminated', 'winner')),
  add column if not exists eliminated_episode int,
  add column if not exists finish_position    int,
  add column if not exists source             text,
  add column if not exists updated_at         timestamptz not null default now();
update public.contestants set status = 'eliminated' where eliminated and status = 'active';

create or replace function public.sync_contestant_flags()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.eliminated := new.status = 'eliminated';
  if new.eliminated and new.eliminated_at is null then new.eliminated_at := now(); end if;
  if not new.eliminated then new.eliminated_at := null; end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists contestants_sync on public.contestants;
create trigger contestants_sync before insert or update on public.contestants
  for each row execute function public.sync_contestant_flags();

-- ── Private results staging (spoilers live here until approved) ──
create table if not exists public.contestant_results (
  contestant_id      uuid primary key references public.contestants (id) on delete cascade,
  eliminated_episode int check (eliminated_episode between 1 and 99),
  finish_position    int check (finish_position between 1 and 9999),
  is_winner          boolean not null default false,
  source             text,
  updated_at         timestamptz not null default now()
);
alter table public.contestant_results enable row level security;
drop policy if exists "results: admin only" on public.contestant_results;
create policy "results: admin only" on public.contestant_results
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- ── Mega Jackpot tiers (follow OFFICIAL release deadlines) ─────
create table if not exists public.jackpot_tiers (
  tier      int primary key check (tier between 1 and 10),
  title     text not null,
  amount    int not null check (amount between 1 and 100000),
  closes_at timestamptz not null
);
insert into public.jackpot_tiers (tier, title, amount, closes_at) values
  (1, 'The Blind Bet',      100000, '2026-12-16 02:00 America/Chicago'),
  (2, 'The Early Investor',  40000, '2026-12-23 02:00 America/Chicago'),
  (3, 'The Strategist',      20000, '2026-12-30 02:00 America/Chicago'),
  (4, 'The Opportunist',     10000, '2027-01-06 02:00 America/Chicago'),
  (5, 'The Coward',           5000, '2027-01-13 02:00 America/Chicago')
on conflict (tier) do nothing;
alter table public.jackpot_tiers enable row level security;
drop policy if exists "tiers: public read" on public.jackpot_tiers;
create policy "tiers: public read" on public.jackpot_tiers for select using (true);
drop policy if exists "tiers: admin write" on public.jackpot_tiers;
create policy "tiers: admin write" on public.jackpot_tiers
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

create table if not exists public.jackpot_tickets (
  user_id       uuid primary key references public.profiles (id) on delete cascade,
  contestant_id uuid not null references public.contestants (id) on delete restrict,
  tier          int not null,
  title         text not null,
  jackpot       int not null check (jackpot > 0),
  created_at    timestamptz not null default now()
);
alter table public.jackpot_tickets enable row level security;
drop policy if exists "tickets: read own or admin" on public.jackpot_tickets;
create policy "tickets: read own or admin" on public.jackpot_tickets
  for select to authenticated using (user_id = (select auth.uid()) or public.is_admin());
revoke insert, update, delete on public.jackpot_tickets from authenticated, anon;

-- Carry over any pre-existing champion picks (made before the first
-- deadline) as locked tickets at the tier in force when they were made.
insert into public.jackpot_tickets (user_id, contestant_id, tier, title, jackpot, created_at)
select p.user_id, p.contestant_id, t.tier, t.title, t.amount, p.updated_at
from public.champion_picks p
join lateral (select * from public.jackpot_tiers t where t.closes_at > p.updated_at order by tier limit 1) t on true
on conflict (user_id) do nothing;

-- ── Betting rounds ─────────────────────────────────────────────
create table if not exists public.betting_rounds (
  id               uuid primary key default gen_random_uuid(),
  name             text not null check (char_length(name) between 1 and 80),
  event_id         uuid references public.events (id) on delete set null,
  episodes         int[] not null check (array_length(episodes, 1) between 1 and 30),
  opens_at         timestamptz,                    -- null = not scheduled
  closes_at        timestamptz,                    -- null = open until closed
  paused           boolean not null default false,
  survival_enabled boolean not null default true,
  allowance_pct    int not null default 50,
  allowance_cap    int not null default 1500,
  wager_min        int not null default 50,
  wager_max        int not null default 500,
  wager_step       int not null default 50,
  status           text not null default 'open' check (status in ('open', 'settled', 'void')),
  settled_at       timestamptz,
  created_at       timestamptz not null default now()
);
alter table public.betting_rounds enable row level security;
drop policy if exists "rounds: members read" on public.betting_rounds;
create policy "rounds: members read" on public.betting_rounds for select to authenticated using (true);
drop policy if exists "rounds: admin insert" on public.betting_rounds;
create policy "rounds: admin insert" on public.betting_rounds
  for insert to authenticated with check (public.is_admin() and status = 'open');
drop policy if exists "rounds: admin update" on public.betting_rounds;
create policy "rounds: admin update" on public.betting_rounds
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "rounds: admin delete" on public.betting_rounds;
create policy "rounds: admin delete" on public.betting_rounds for delete to authenticated using (public.is_admin());
revoke update on public.betting_rounds from authenticated;
grant update (name, event_id, episodes, opens_at, closes_at, paused, survival_enabled) on public.betting_rounds to authenticated;

-- Limits are copied from the settings when a round is created.
create or replace function public.round_defaults()
returns trigger language plpgsql security definer set search_path = '' as $$
declare s public.season_settings;
begin
  select * into s from public.season_settings where id = 1;
  new.allowance_pct := s.allowance_pct; new.allowance_cap := s.allowance_cap;
  new.wager_min := s.wager_min; new.wager_max := s.wager_max; new.wager_step := s.wager_step;
  return new;
end $$;
drop trigger if exists rounds_defaults on public.betting_rounds;
create trigger rounds_defaults before insert on public.betting_rounds
  for each row execute function public.round_defaults();

create or replace function public.round_accepting(r public.betting_rounds)
returns boolean language sql stable set search_path = '' as $$
  select r.status = 'open' and not r.paused and r.opens_at is not null and r.opens_at <= now()
     and (r.closes_at is null or now() < r.closes_at);
$$;

-- Per-player snapshot taken when a round opens: never reset afterwards.
create table if not exists public.round_entries (
  round_id        uuid not null references public.betting_rounds (id) on delete cascade,
  user_id         uuid not null references public.profiles (id) on delete cascade,
  opening_balance int not null,
  allowance       int not null,
  bailout         int not null default 0,
  created_at      timestamptz not null default now(),
  primary key (round_id, user_id)
);
alter table public.round_entries enable row level security;
drop policy if exists "entries: read" on public.round_entries;
create policy "entries: read" on public.round_entries for select to authenticated using (true);
revoke insert, update, delete on public.round_entries from authenticated, anon;

-- ── Survival bets ──────────────────────────────────────────────
create table if not exists public.survival_bets (
  id            uuid primary key default gen_random_uuid(),
  round_id      uuid not null references public.betting_rounds (id) on delete restrict,
  user_id       uuid not null references public.profiles (id) on delete cascade,
  contestant_id uuid not null references public.contestants (id) on delete restrict,
  wager         int not null check (wager > 0),
  outcome       text check (outcome in ('won', 'lost', 'void')),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (round_id, user_id, contestant_id)
);
alter table public.survival_bets enable row level security;
drop policy if exists "survival: read" on public.survival_bets;
create policy "survival: read" on public.survival_bets for select to authenticated using (
  user_id = (select auth.uid()) or public.is_admin()
  or exists (select 1 from public.betting_rounds r where r.id = round_id
             and (r.status <> 'open' or (r.closes_at is not null and r.closes_at <= now()))));
revoke insert, update, delete on public.survival_bets from authenticated, anon;

-- ── Prop bets live in rounds too (old questions keep their own deadline) ──
alter table public.questions add column if not exists round_id uuid references public.betting_rounds (id) on delete set null;
grant update (event_id, prompt, options, locks_at, round_id) on public.questions to authenticated;
alter table public.predictions drop constraint if exists predictions_wager_check;
alter table public.predictions add constraint predictions_wager_check check (wager between 1 and 100000);

create or replace function public.question_closed(q public.questions)
returns boolean language sql stable set search_path = '' as $$
  select case when q.round_id is null then now() >= q.locks_at
    else not coalesce((select public.round_accepting(r) from public.betting_rounds r where r.id = q.round_id), false)
         and coalesce((select r.opens_at is not null and r.opens_at <= now() from public.betting_rounds r where r.id = q.round_id), false)
  end;
$$;

drop policy if exists "predictions: read" on public.predictions;
create policy "predictions: read" on public.predictions
  for select to authenticated using (
    user_id = (select auth.uid()) or public.is_admin()
    or (select public.question_closed(q) from public.questions q where q.id = question_id));

-- ── BeastPay ───────────────────────────────────────────────────
create table if not exists public.transfers (
  id         uuid primary key default gen_random_uuid(),
  from_user  uuid not null references public.profiles (id) on delete cascade,
  to_user    uuid not null references public.profiles (id) on delete cascade,
  amount     int not null check (amount between 1 and 100),
  memo       text check (char_length(memo) <= 80),
  round_key  text not null,
  created_at timestamptz not null default now(),
  check (from_user <> to_user)
);
alter table public.transfers enable row level security;
drop policy if exists "transfers: members read" on public.transfers;
create policy "transfers: members read" on public.transfers for select to authenticated using (true);
revoke insert, update, delete on public.transfers from authenticated, anon;

-- ── Activity feed (only ever written at publish time) ──────────
create table if not exists public.activity (
  id         bigint generated always as identity primary key,
  kind       text not null,
  user_id    uuid references public.profiles (id) on delete cascade,
  body       text not null,
  created_at timestamptz not null default now()
);
alter table public.activity enable row level security;
drop policy if exists "activity: members read" on public.activity;
create policy "activity: members read" on public.activity for select to authenticated using (true);
revoke insert, update, delete on public.activity from authenticated, anon;

-- ── BeastCredit history: one row per player per results approval ──
create table if not exists public.balance_snapshots (
  id         bigint generated always as identity primary key,
  batch      int not null,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  balance    int not null,
  rating     text not null,
  created_at timestamptz not null default now(),
  unique (batch, user_id)
);
alter table public.balance_snapshots enable row level security;
drop policy if exists "snapshots: members read" on public.balance_snapshots;
create policy "snapshots: members read" on public.balance_snapshots for select to authenticated using (true);
revoke insert, update, delete on public.balance_snapshots from authenticated, anon;

-- ── Beast Street Journal ───────────────────────────────────────
create table if not exists public.journal_editions (
  id           uuid primary key default gen_random_uuid(),
  round_id     uuid unique references public.betting_rounds (id) on delete set null,
  headline     text not null check (char_length(headline) between 1 and 200),
  body         text not null check (char_length(body) <= 20000),
  status       text not null default 'draft' check (status in ('draft', 'published')),
  source       text not null default 'template' check (source in ('ai', 'template', 'manual')),
  stats        jsonb,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  published_at timestamptz
);
alter table public.journal_editions enable row level security;
drop policy if exists "journal: read published" on public.journal_editions;
create policy "journal: read published" on public.journal_editions
  for select to authenticated using (status = 'published' or public.is_admin());
drop policy if exists "journal: admin write" on public.journal_editions;
create policy "journal: admin write" on public.journal_editions
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- ════════════════════════════════════════════════════════════════
-- Functions
-- ════════════════════════════════════════════════════════════════

create or replace function public.credit_rating(p_balance int)
returns text language sql immutable set search_path = '' as $$
  select case when p_balance >= 5000 then 'AAA' when p_balance >= 2000 then 'AA'
              when p_balance >= 1000 then 'A'   when p_balance >= 500  then 'BBB'
              when p_balance >= 250  then 'CCC' when p_balance >= 100  then 'D' else 'F' end;
$$;

create or replace function public.display_name_of(p_user uuid)
returns text language sql stable security definer set search_path = '' as $$
  select coalesce(nullif(display_name, ''), split_part(email, '@', 1)) from public.profiles where id = p_user;
$$;

-- Money currently on the line (open prop bets + open survival bets).
create or replace function public.pending_stake(p_user uuid, p_except uuid default null)
returns int language sql stable security definer set search_path = '' as $$
  select (select coalesce(sum(p.wager), 0) from public.predictions p
          join public.questions q on q.id = p.question_id
          where p.user_id = p_user and q.status = 'open' and p.outcome is null
            and (p_except is null or p.question_id <> p_except))::int
       + (select coalesce(sum(b.wager), 0) from public.survival_bets b
          where b.user_id = p_user and b.outcome is null
            and (p_except is null or b.id <> p_except))::int;
$$;

-- Amount staked in a round (survival + props), optionally excluding one bet.
create or replace function public.round_spent(p_round uuid, p_user uuid, p_except uuid default null)
returns int language sql stable security definer set search_path = '' as $$
  select (select coalesce(sum(wager), 0) from public.survival_bets
          where round_id = p_round and user_id = p_user and coalesce(outcome, '') <> 'void'
            and (p_except is null or id <> p_except))::int
       + (select coalesce(sum(p.wager), 0) from public.predictions p join public.questions q on q.id = p.question_id
          where q.round_id = p_round and p.user_id = p_user and coalesce(p.outcome, '') <> 'void'
            and (p_except is null or q.id <> p_except))::int;
$$;

-- Snapshot every player for an opened round: Federal Reserve top-up first,
-- then the allowance. Idempotent (existing entries are never touched).
create or replace function public.ensure_round_entries(p_round uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  r public.betting_rounds;
  s public.season_settings;
  p record;
  bal int;
  topup int;
begin
  select * into r from public.betting_rounds where id = p_round;
  if not found or r.status <> 'open' or r.opens_at is null or r.opens_at > now() then return; end if;
  if not exists (select 1 from public.profiles pr where not exists
      (select 1 from public.round_entries e where e.round_id = p_round and e.user_id = pr.id)) then
    return;
  end if;
  select * into s from public.season_settings where id = 1;
  perform pg_advisory_xact_lock(hashtext('round-entries:' || p_round));
  for p in select pr.id from public.profiles pr
           where not exists (select 1 from public.round_entries e where e.round_id = p_round and e.user_id = pr.id)
  loop
    bal := public.balance_of(p.id);
    topup := greatest(0, s.bailout_floor - bal);
    if topup > 0 then
      insert into public.ledger (user_id, amount, kind, ref, note)
      values (p.id, topup, 'bailout', 'round:' || p_round, 'Federal Reserve top-up')
      on conflict (user_id, kind, ref) do nothing;
      if found then
        insert into public.activity (kind, user_id, body) values ('bailout', p.id,
          format('BREAKING: %s has received federal bailout #%s.', public.display_name_of(p.id),
            (select count(*) from public.ledger l where l.user_id = p.id and l.kind = 'bailout')));
      else
        topup := 0;
      end if;
    end if;
    insert into public.round_entries (round_id, user_id, opening_balance, allowance, bailout)
    values (p_round, p.id, bal + topup,
            (least((bal + topup) * r.allowance_pct / 100, r.allowance_cap) / 50) * 50, topup)
    on conflict do nothing;
  end loop;
end $$;

-- What the bets page needs about one round, for the signed-in player.
create or replace function public.my_round(p_round uuid)
returns table (accepting boolean, allowance int, spent int, available int, bailout int, bets int)
language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); r public.betting_rounds; e public.round_entries;
begin
  if uid is null then return; end if;
  perform public.ensure_round_entries(p_round);
  select * into r from public.betting_rounds where id = p_round;
  if not found then return; end if;
  select * into e from public.round_entries where round_id = p_round and user_id = uid;
  return query select public.round_accepting(r), coalesce(e.allowance, 0), public.round_spent(p_round, uid),
    public.balance_of(uid) - public.pending_stake(uid), coalesce(e.bailout, 0),
    (select count(*)::int from public.survival_bets b where b.round_id = p_round and b.user_id = uid and coalesce(b.outcome,'') <> 'void');
end $$;

-- Shared wager checks for a round. Raises with a friendly message.
create or replace function public.check_round_wager(r public.betting_rounds, uid uuid, p_wager int, p_except uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare e public.round_entries; avail int; room int;
begin
  if not public.round_accepting(r) then raise exception 'The markets are officially closed.'; end if;
  if p_wager is null or p_wager < r.wager_min or p_wager > r.wager_max or p_wager % r.wager_step <> 0 then
    raise exception 'Bets are % to % BB in steps of %.', r.wager_min, r.wager_max, r.wager_step;
  end if;
  perform public.ensure_round_entries(r.id);
  select * into e from public.round_entries where round_id = r.id and user_id = uid;
  if not found then raise exception 'You are not registered for this round yet. Refresh and try again.'; end if;
  room := e.allowance - public.round_spent(r.id, uid, p_except);
  if p_wager > room then raise exception 'Round limit reached: % BB left to wager this round.', greatest(room, 0); end if;
  avail := public.balance_of(uid) - public.pending_stake(uid, p_except);
  if p_wager > avail then raise exception 'Insufficient Beast Bucks: % BB available.', greatest(avail, 0); end if;
end $$;

create or replace function public.place_survival_bet(p_round uuid, p_contestant uuid, p_wager int)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); r public.betting_rounds; existing public.survival_bets;
begin
  if uid is null then raise exception 'Sign in first.' using errcode = '42501'; end if;
  perform 1 from public.profiles where id = uid for update;          -- serialize this player's money
  select * into r from public.betting_rounds where id = p_round for share;
  if not found then raise exception 'Round not found.'; end if;
  if not r.survival_enabled then raise exception 'Survival markets are closed for this round.'; end if;
  if not exists (select 1 from public.contestants where id = p_contestant and status = 'active') then
    raise exception 'That contestant is not eligible.';
  end if;
  select * into existing from public.survival_bets
   where round_id = p_round and user_id = uid and contestant_id = p_contestant;
  if existing.id is null and (select count(*) from public.survival_bets
      where round_id = p_round and user_id = uid and coalesce(outcome, '') <> 'void') >= 3 then
    raise exception 'Maximum three survival bets per round.';
  end if;
  perform public.check_round_wager(r, uid, p_wager, existing.id);
  insert into public.survival_bets (round_id, user_id, contestant_id, wager)
  values (p_round, uid, p_contestant, p_wager)
  on conflict (round_id, user_id, contestant_id) do update set wager = excluded.wager, updated_at = now();
end $$;

create or replace function public.cancel_survival_bet(p_round uuid, p_contestant uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); r public.betting_rounds;
begin
  if uid is null then raise exception 'Sign in first.' using errcode = '42501'; end if;
  select * into r from public.betting_rounds where id = p_round;
  if not found or not public.round_accepting(r) then raise exception 'The markets are officially closed.'; end if;
  delete from public.survival_bets where round_id = p_round and user_id = uid and contestant_id = p_contestant and outcome is null;
end $$;

-- Prop bets: round questions follow the round's window and limits;
-- older stand-alone questions keep their own deadline.
create or replace function public.place_prediction(p_question uuid, p_option int, p_wager int)
returns int language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); q public.questions; r public.betting_rounds; s public.season_settings; avail int;
begin
  if uid is null then raise exception 'Sign in first.' using errcode = '42501'; end if;
  perform 1 from public.profiles where id = uid for update;
  select * into q from public.questions where id = p_question for share;
  if not found or q.status <> 'open' then raise exception 'The markets are officially closed.'; end if;
  if p_option is null or p_option < 0 or p_option >= array_length(q.options, 1) then raise exception 'Pick one of the answers.'; end if;
  if q.round_id is not null then
    select * into r from public.betting_rounds where id = q.round_id for share;
    perform public.check_round_wager(r, uid, p_wager, p_question);
  else
    if now() >= q.locks_at then raise exception 'The markets are officially closed.'; end if;
    select * into s from public.season_settings where id = 1;
    if p_wager is null or p_wager < s.wager_min or p_wager > s.wager_max or p_wager % s.wager_step <> 0 then
      raise exception 'Bets are % to % BB in steps of %.', s.wager_min, s.wager_max, s.wager_step;
    end if;
    avail := public.balance_of(uid) - public.pending_stake(uid, p_question);
    if p_wager > avail then raise exception 'Insufficient Beast Bucks: % BB available.', greatest(avail, 0); end if;
  end if;
  insert into public.predictions (question_id, user_id, option_index, wager) values (p_question, uid, p_option, p_wager)
  on conflict (question_id, user_id) do update set option_index = excluded.option_index, wager = excluded.wager, updated_at = now();
  return public.balance_of(uid) - public.pending_stake(uid);
end $$;

create or replace function public.withdraw_prediction(p_question uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); q public.questions;
begin
  if uid is null then raise exception 'Sign in first.' using errcode = '42501'; end if;
  select * into q from public.questions where id = p_question;
  if not found or q.status <> 'open' or public.question_closed(q)
     or (q.round_id is not null and not coalesce((select public.round_accepting(r) from public.betting_rounds r where r.id = q.round_id), false)) then
    raise exception 'The markets are officially closed.';
  end if;
  delete from public.predictions where question_id = p_question and user_id = uid;
end $$;

-- Settle a prop. p_correct null = void and refund. No bailouts here any more:
-- the Federal Reserve tops players up when the next round opens.
create or replace function public.resolve_question(p_question uuid, p_correct int)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare q public.questions; won int := 0; lost int := 0; voided int := 0;
begin
  if not public.is_admin() then raise exception 'Admins only.' using errcode = '42501'; end if;
  select * into q from public.questions where id = p_question for update;
  if not found then raise exception 'Question not found.'; end if;
  if q.status <> 'open' then raise exception 'This question was already settled.'; end if;
  if p_correct is not null and not public.question_closed(q) then
    raise exception 'Betting is still open. Close it before settling.';
  end if;
  if p_correct is null then
    update public.predictions set outcome = 'void' where question_id = p_question and outcome is null;
    get diagnostics voided = row_count;
    update public.questions set status = 'void', resolved_at = now() where id = p_question;
    return jsonb_build_object('won', 0, 'lost', 0, 'void', voided);
  end if;
  if p_correct < 0 or p_correct >= array_length(q.options, 1) then raise exception 'Pick the correct answer.'; end if;
  insert into public.ledger (user_id, amount, kind, ref)
  select p.user_id, case when p.option_index = p_correct then p.wager else -p.wager end, 'prediction', p_question::text
  from public.predictions p where p.question_id = p_question and p.outcome is null
  on conflict (user_id, kind, ref) do nothing;
  update public.predictions set outcome = case when option_index = p_correct then 'won' else 'lost' end
  where question_id = p_question and outcome is null;
  select count(*) filter (where outcome = 'won'), count(*) filter (where outcome = 'lost') into won, lost
  from public.predictions where question_id = p_question;
  update public.questions set status = 'resolved', correct_option = p_correct, resolved_at = now() where id = p_question;
  return jsonb_build_object('won', won, 'lost', lost, 'void', 0);
end $$;

-- Void a whole round: every open bet in it is refunded (stake released).
create or replace function public.void_round(p_round uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare n int; m int;
begin
  if not public.is_admin() then raise exception 'Admins only.' using errcode = '42501'; end if;
  perform 1 from public.betting_rounds where id = p_round and status = 'open' for update;
  if not found then raise exception 'Only an unsettled round can be voided.'; end if;
  update public.survival_bets set outcome = 'void', updated_at = now() where round_id = p_round and outcome is null;
  get diagnostics n = row_count;
  update public.predictions p set outcome = 'void' from public.questions q
   where q.id = p.question_id and q.round_id = p_round and p.outcome is null;
  get diagnostics m = row_count;
  update public.questions set status = 'void', resolved_at = now() where round_id = p_round and status = 'open';
  update public.betting_rounds set status = 'void', settled_at = now() where id = p_round;
  return jsonb_build_object('survival_refunded', n, 'props_refunded', m);
end $$;

-- Refund single survival bets (e.g. a contestant whose result can't be determined).
create or replace function public.void_survival_bet(p_bet uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Admins only.' using errcode = '42501'; end if;
  update public.survival_bets set outcome = 'void', updated_at = now() where id = p_bet and outcome is null;
end $$;

-- Changing a round's episodes after people have bet would silently change
-- their terms: refuse, and point the admin at "void and refund".
create or replace function public.guard_round_edit()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.episodes is distinct from old.episodes and exists
     (select 1 from public.survival_bets where round_id = old.id and coalesce(outcome, '') <> 'void') then
    raise exception 'People have already bet on these episodes. Void and refund the round, then create a new one.';
  end if;
  if old.status <> 'open' and (new.opens_at is distinct from old.opens_at or new.closes_at is distinct from old.closes_at
     or new.paused is distinct from old.paused) then
    raise exception 'This round is already settled.';
  end if;
  return new;
end $$;
drop trigger if exists rounds_guard on public.betting_rounds;
create trigger rounds_guard before update on public.betting_rounds
  for each row execute function public.guard_round_edit();

-- ── Mega Jackpot ───────────────────────────────────────────────
create or replace function public.current_jackpot_tier()
returns public.jackpot_tiers language sql stable set search_path = '' as $$
  select * from public.jackpot_tiers where closes_at > now() order by tier limit 1;
$$;

create or replace function public.lock_jackpot_ticket(p_contestant uuid)
returns int language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); t public.jackpot_tiers;
begin
  if uid is null then raise exception 'Sign in first.' using errcode = '42501'; end if;
  perform 1 from public.profiles where id = uid for update;
  if exists (select 1 from public.jackpot_tickets where user_id = uid) then
    raise exception 'One pick. One fortune. No second chances. Your ticket is already locked.';
  end if;
  t := public.current_jackpot_tier();
  if t.tier is null then raise exception 'Mega Jackpot entries are closed.'; end if;
  if not exists (select 1 from public.contestants where id = p_contestant and status = 'active') then
    raise exception 'That contestant is not eligible.';
  end if;
  insert into public.jackpot_tickets (user_id, contestant_id, tier, title, jackpot)
  values (uid, p_contestant, t.tier, t.title, t.amount);
  insert into public.activity (kind, user_id, body) values ('ticket', uid,
    format('%s has locked in a %s BB Mega Jackpot ticket. (%s)', public.display_name_of(uid), to_char(t.amount, 'FM999,999'), t.title));
  return t.amount;
end $$;

-- The old changeable champion pick is retired in favour of the jackpot.
create or replace function public.pick_champion(p_contestant uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  raise exception 'Champion picks have been replaced by the Mega Jackpot.';
end $$;

-- ── Snapshot balances + BeastCredit after each approval ────────
create or replace function public.take_snapshot()
returns int language plpgsql security definer set search_path = '' as $$
declare b int; p record; prev text; cur text; bal int; rank_order text[] := array['F','D','CCC','BBB','A','AA','AAA'];
begin
  b := coalesce((select max(batch) from public.balance_snapshots), 0) + 1;
  for p in select id from public.profiles loop
    bal := public.balance_of(p.id);
    cur := public.credit_rating(bal);
    prev := (select rating from public.balance_snapshots where user_id = p.id order by batch desc limit 1);
    insert into public.balance_snapshots (batch, user_id, balance, rating) values (b, p.id, bal, cur);
    if prev is not null and prev <> cur then
      insert into public.activity (kind, user_id, body) values (
        case when array_position(rank_order, cur) > array_position(rank_order, prev) then 'upgrade' else 'downgrade' end,
        p.id,
        case when array_position(rank_order, cur) > array_position(rank_order, prev)
          then format('BeastCredit upgrades %s from %s to %s. Analysts are reportedly stunned.', public.display_name_of(p.id), prev, cur)
          else format('BeastCredit downgrades %s from %s to %s. Markets remain concerned.', public.display_name_of(p.id), prev, cur) end);
    end if;
  end loop;
  return b;
end $$;

-- ── Results: preview (admin, contains spoilers) and approve ────
create or replace function public.preview_results(p_through int)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare out jsonb;
begin
  if not public.is_admin() then raise exception 'Admins only.' using errcode = '42501'; end if;
  with newly as (
    select c.id, c.number, c.name, r.eliminated_episode from public.contestant_results r
    join public.contestants c on c.id = r.contestant_id
    where r.eliminated_episode <= p_through and c.status = 'active'),
  rounds as (
    select * from public.betting_rounds where status = 'open' and (select max(e) from unnest(episodes) e) <= p_through),
  bets as (
    select b.id, b.wager, public.display_name_of(b.user_id) as player, c.name as contestant, rd.name as round,
      case when coalesce(cr.eliminated_episode, case when c.status = 'eliminated' then c.eliminated_episode end) is null
             or coalesce(cr.eliminated_episode, c.eliminated_episode) > (select max(e) from unnest(rd.episodes) e) then 'won'
           when coalesce(cr.eliminated_episode, c.eliminated_episode) < (select min(e) from unnest(rd.episodes) e) then 'void'
           else 'lost' end as outcome
    from public.survival_bets b join rounds rd on rd.id = b.round_id
    join public.contestants c on c.id = b.contestant_id
    left join public.contestant_results cr on cr.contestant_id = c.id and cr.eliminated_episode <= p_through
    where b.outcome is null)
  select jsonb_build_object(
    'eliminated', coalesce((select jsonb_agg(to_jsonb(n) order by n.eliminated_episode, n.number) from newly n), '[]'),
    'rounds', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'closes_at', closes_at)) from rounds), '[]'),
    'bets', coalesce((select jsonb_agg(to_jsonb(b) order by b.round, b.player) from bets b), '[]'),
    'tickets', coalesce((select jsonb_agg(jsonb_build_object('player', public.display_name_of(t.user_id), 'contestant', n.name, 'jackpot', t.jackpot))
                         from public.jackpot_tickets t join newly n on n.id = t.contestant_id), '[]'),
    'winner', (select jsonb_build_object('id', c.id, 'name', c.name) from public.contestant_results r
               join public.contestants c on c.id = r.contestant_id where r.is_winner limit 1))
  into out;
  return out;
end $$;

-- APPROVE & PUBLISH RESULTS through episode p_through. Idempotent: bets
-- already settled are skipped and every payout has a unique ledger ref.
create or replace function public.approve_results(p_through int, p_crown_winner boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  rd public.betting_rounds; b record; c record; t record;
  maxep int; minep int; elim int; res text;
  n_elim int := 0; n_bets int := 0; settled_rounds uuid[] := '{}'; batch int; winner uuid;
begin
  if not public.is_admin() then raise exception 'Admins only.' using errcode = '42501'; end if;
  if p_through is null or p_through < 1 or p_through > 99 then raise exception 'Choose the last episode you watched.'; end if;
  perform 1 from public.season_settings where id = 1 for update;   -- one approval at a time

  -- 1. Publish contestant statuses (only what we've watched).
  for c in select ct.id, ct.name, r.eliminated_episode, r.finish_position from public.contestant_results r
           join public.contestants ct on ct.id = r.contestant_id
           where r.eliminated_episode <= p_through and ct.status = 'active' loop
    update public.contestants set status = 'eliminated', eliminated_episode = c.eliminated_episode,
      finish_position = coalesce(c.finish_position, finish_position) where id = c.id;
    n_elim := n_elim + 1;
    for t in select * from public.jackpot_tickets where contestant_id = c.id loop
      insert into public.activity (kind, user_id, body) values ('collapse', t.user_id,
        format('A retirement plan has collapsed: %s''s %s BB Mega Jackpot pick, %s, has been eliminated.',
               public.display_name_of(t.user_id), to_char(t.jackpot, 'FM999,999'), c.name));
    end loop;
  end loop;
  update public.season_settings set published_through = greatest(published_through, p_through), updated_at = now() where id = 1;

  -- 2–3. Settle survival bets in rounds fully covered by the approved episodes.
  for rd in select * from public.betting_rounds where status = 'open'
            and (select max(e) from unnest(episodes) e) <= p_through for update loop
    maxep := (select max(e) from unnest(rd.episodes) e);
    minep := (select min(e) from unnest(rd.episodes) e);
    if rd.closes_at is null or rd.closes_at > now() then
      update public.betting_rounds set closes_at = now() where id = rd.id;   -- markets close at settlement
    end if;
    for b in select sb.*, ct.status as cstatus, ct.eliminated_episode as cep from public.survival_bets sb
             join public.contestants ct on ct.id = sb.contestant_id
             where sb.round_id = rd.id and sb.outcome is null for update of sb loop
      elim := case when b.cstatus = 'eliminated' then b.cep end;
      res := case when elim is null or elim > maxep then 'won' when elim < minep then 'void' else 'lost' end;
      if res <> 'void' then
        insert into public.ledger (user_id, amount, kind, ref)
        values (b.user_id, case when res = 'won' then b.wager else -b.wager end, 'survival', b.id::text)
        on conflict (user_id, kind, ref) do nothing;
      end if;
      update public.survival_bets set outcome = res, updated_at = now() where id = b.id;
      n_bets := n_bets + 1;
    end loop;
    update public.betting_rounds set status = 'settled', settled_at = now() where id = rd.id;
    settled_rounds := settled_rounds || rd.id;
  end loop;

  -- 4. Crown the champion and pay every matching jackpot ticket (once).
  if p_crown_winner then
    select contestant_id into winner from public.contestant_results where is_winner limit 1;
    if winner is null then raise exception 'Mark the winner in the results first.'; end if;
    perform public.crown_champion(winner);
  end if;

  -- 5–6. Leaderboard snapshot + BeastCredit changes.
  batch := public.take_snapshot();
  return jsonb_build_object('eliminated', n_elim, 'bets_settled', n_bets, 'rounds', to_jsonb(settled_rounds), 'batch', batch);
end $$;

create or replace function public.crown_champion(p_contestant uuid)
returns int language plpgsql security definer set search_path = '' as $$
declare s public.season_settings; paid int;
begin
  if not public.is_admin() then raise exception 'Admins only.' using errcode = '42501'; end if;
  select * into s from public.season_settings where id = 1 for update;
  if s.winner_contestant_id is not null and s.winner_contestant_id <> p_contestant then
    raise exception 'A different champion has already been crowned.';
  end if;
  update public.contestants set status = 'winner', finish_position = 1 where id = p_contestant;
  update public.season_settings set winner_contestant_id = p_contestant,
    winner_declared_at = coalesce(winner_declared_at, now()) where id = 1;
  insert into public.ledger (user_id, amount, kind, ref, note)
  select t.user_id, t.jackpot, 'jackpot', 'season', 'Mega Jackpot: ' || t.title
  from public.jackpot_tickets t where t.contestant_id = p_contestant
  on conflict (user_id, kind, ref) do nothing;
  get diagnostics paid = row_count;
  if paid > 0 then
    insert into public.activity (kind, user_id, body)
    select 'jackpot', t.user_id, format('MEGA JACKPOT: %s wins %s BB. Markets in freefall.',
      public.display_name_of(t.user_id), to_char(t.jackpot, 'FM999,999'))
    from public.jackpot_tickets t where t.contestant_id = p_contestant;
  end if;
  return paid;
end $$;

-- Old declare_champion now routes to the jackpot payout.
create or replace function public.declare_champion(p_contestant uuid)
returns int language plpgsql security definer set search_path = '' as $$
begin
  return public.crown_champion(p_contestant);
end $$;

-- ── BeastPay ───────────────────────────────────────────────────
create or replace function public.current_round_key()
returns text language sql stable security definer set search_path = '' as $$
  select coalesce((select id::text from public.betting_rounds where opens_at is not null and opens_at <= now()
                   order by opens_at desc limit 1), 'preseason');
$$;

create or replace function public.send_bb(p_to uuid, p_amount int, p_memo text)
returns int language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); s public.season_settings; key text; sent int; tid uuid; memo text;
begin
  if uid is null then raise exception 'Sign in first.' using errcode = '42501'; end if;
  if p_to is null or p_to = uid then raise exception 'You cannot pay yourself. We checked.'; end if;
  if not exists (select 1 from public.profiles where id = p_to) then raise exception 'Recipient not found.'; end if;
  perform 1 from public.profiles where id = uid for update;
  select * into s from public.season_settings where id = 1;
  if p_amount is null or p_amount < 1 or p_amount > s.transfer_limit then
    raise exception 'BeastPay moves 1 to % BB. Anything more would be irresponsible.', s.transfer_limit;
  end if;
  key := public.current_round_key();
  sent := (select coalesce(sum(amount), 0) from public.transfers where from_user = uid and round_key = key);
  if sent + p_amount > s.transfer_limit then
    raise exception 'BeastPay limit reached: % BB per round. You have % BB left to give.', s.transfer_limit, greatest(s.transfer_limit - sent, 0);
  end if;
  if p_amount > public.balance_of(uid) - public.pending_stake(uid) then raise exception 'Insufficient Beast Bucks.'; end if;
  memo := nullif(left(trim(coalesce(p_memo, '')), 80), '');
  insert into public.transfers (from_user, to_user, amount, memo, round_key) values (uid, p_to, p_amount, memo, key)
  returning id into tid;
  insert into public.ledger (user_id, amount, kind, ref, note) values
    (uid, -p_amount, 'transfer', 'out:' || tid, memo), (p_to, p_amount, 'transfer', 'in:' || tid, memo);
  insert into public.activity (kind, user_id, body) values ('transfer', uid,
    format('%s paid %s %s BB%s', public.display_name_of(uid), public.display_name_of(p_to), p_amount,
           case when memo is null then '.' else ' — "' || memo || '"' end));
  return s.transfer_limit - sent - p_amount;
end $$;

-- ── Read models (published data only) ──────────────────────────
-- Every member's settled ledger rows, tagged with their round, for the
-- leaderboard, profiles and awards. Only settled outcomes ever reach the ledger.
create or replace function public.economy_ledger()
returns table (user_id uuid, amount int, kind text, round_id uuid, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select l.user_id, l.amount, l.kind,
    case l.kind
      when 'survival' then (select b.round_id from public.survival_bets b where b.id::text = l.ref)
      when 'prediction' then (select q.round_id from public.questions q where q.id::text = l.ref)
      when 'bailout' then case when l.ref like 'round:%' then substr(l.ref, 7)::uuid end
    end,
    l.created_at
  from public.ledger l where (select auth.uid()) is not null;
$$;

-- Jackpot ticket status for everyone. The contestant name is shown only for
-- your own ticket, or for everyone once entries have closed.
create or replace function public.jackpot_board()
returns table (user_id uuid, jackpot int, title text, tier int, status text, contestant text, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select t.user_id, t.jackpot, t.title, t.tier, c.status,
    case when t.user_id = (select auth.uid()) or public.is_admin()
           or not exists (select 1 from public.jackpot_tiers where closes_at > now())
         then c.name end,
    t.created_at
  from public.jackpot_tickets t join public.contestants c on c.id = t.contestant_id
  where (select auth.uid()) is not null;
$$;

-- ── Grants ─────────────────────────────────────────────────────
do $$
declare f text;
begin
  foreach f in array array[
    'public.ensure_round_entries(uuid)', 'public.round_spent(uuid, uuid, uuid)',
    'public.check_round_wager(public.betting_rounds, uuid, int, uuid)', 'public.take_snapshot()',
    'public.display_name_of(uuid)', 'public.pending_stake(uuid, uuid)', 'public.balance_of(uuid)',
    'public.current_round_key()', 'public.round_defaults()', 'public.sync_contestant_flags()', 'public.guard_round_edit()']
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
  end loop;
  foreach f in array array[
    'public.my_round(uuid)', 'public.place_survival_bet(uuid, uuid, int)', 'public.cancel_survival_bet(uuid, uuid)',
    'public.place_prediction(uuid, int, int)', 'public.withdraw_prediction(uuid)', 'public.resolve_question(uuid, int)',
    'public.void_round(uuid)', 'public.void_survival_bet(uuid)', 'public.lock_jackpot_ticket(uuid)',
    'public.preview_results(int)', 'public.approve_results(int, boolean)', 'public.crown_champion(uuid)',
    'public.declare_champion(uuid)', 'public.send_bb(uuid, int, text)', 'public.economy_ledger()', 'public.jackpot_board()',
    'public.my_wallet()']
  loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
grant execute on function public.credit_rating(int) to anon, authenticated;
grant execute on function public.current_jackpot_tier() to anon, authenticated;

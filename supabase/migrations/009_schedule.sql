-- 009: Season schedule rules.
--  • A break window (Christmas): no bets, no round snapshots, no bailouts.
--  • Every bet needs the "No spoilers: I haven't watched ahead" pledge.
--  • The next round opens automatically when the previous one settles.
--  • Mega Jackpot tier deadlines must run in tier order; every change is logged.
--  • Admin "spoiler fraud" feed post.
-- Additive and safe to re-run. Existing bets, tickets and ledger rows are untouched.

-- ── Break window ──────────────────────────────────────────────
alter table public.season_settings add column if not exists break_starts_at timestamptz;
alter table public.season_settings add column if not exists break_ends_at   timestamptz;  -- betting may resume
alter table public.season_settings add column if not exists break_back_at   timestamptz;  -- banner shows until
alter table public.season_settings add column if not exists break_label     text;
grant update (break_starts_at, break_ends_at, break_back_at, break_label) on public.season_settings to authenticated;

create or replace function public.on_break()
returns boolean language sql stable set search_path = '' as $$
  select coalesce((select now() >= s.break_starts_at and now() < s.break_ends_at
                   from public.season_settings s where s.id = 1), false);
$$;
grant execute on function public.on_break() to anon, authenticated;

-- Round snapshots (and the bailouts they pay) never happen during a break.
do $$ begin
  if to_regprocedure('public.ensure_round_entries_core(uuid)') is null then
    alter function public.ensure_round_entries(uuid) rename to ensure_round_entries_core;
  end if;
end $$;
revoke execute on function public.ensure_round_entries_core(uuid) from public, anon, authenticated;
create or replace function public.ensure_round_entries(p_round uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if public.on_break() then return; end if;
  perform public.ensure_round_entries_core(p_round);
end $$;
revoke execute on function public.ensure_round_entries(uuid) from public, anon, authenticated;

-- Shared wager checks: now also closed during a break.
create or replace function public.check_round_wager(r public.betting_rounds, uid uuid, p_wager int, p_except uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare e public.round_entries; avail int; room int;
begin
  if public.on_break() then raise exception 'We''re on break. Betting reopens after the holiday.'; end if;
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
revoke execute on function public.check_round_wager(public.betting_rounds, uuid, int, uuid) from public, anon, authenticated;

-- my_round reports "not accepting" during a break.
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
  return query select public.round_accepting(r) and not public.on_break(), coalesce(e.allowance, 0), public.round_spent(p_round, uid),
    public.balance_of(uid) - public.pending_stake(uid), coalesce(e.bailout, 0),
    (select count(*)::int from public.survival_bets b where b.round_id = p_round and b.user_id = uid and coalesce(b.outcome,'') <> 'void');
end $$;

-- ── "No spoilers" pledge on every bet ─────────────────────────
alter table public.survival_bets add column if not exists no_spoilers_at timestamptz;
alter table public.predictions   add column if not exists no_spoilers_at timestamptz;

do $$ begin
  if to_regprocedure('public.place_survival_bet_core(uuid, uuid, integer)') is null then
    alter function public.place_survival_bet(uuid, uuid, integer) rename to place_survival_bet_core;
  end if;
  if to_regprocedure('public.place_prediction_core(uuid, integer, integer)') is null then
    alter function public.place_prediction(uuid, integer, integer) rename to place_prediction_core;
  end if;
end $$;
revoke execute on function public.place_survival_bet_core(uuid, uuid, integer) from public, anon, authenticated;
revoke execute on function public.place_prediction_core(uuid, integer, integer) from public, anon, authenticated;

-- Old three-argument calls still exist (cached pages); they get a clear message.
create or replace function public.place_survival_bet(p_round uuid, p_contestant uuid, p_wager int)
returns void language plpgsql security definer set search_path = '' as $$
begin raise exception 'Tick "No spoilers: I haven''t watched ahead" to place a bet.'; end $$;
create or replace function public.place_prediction(p_question uuid, p_option int, p_wager int)
returns int language plpgsql security definer set search_path = '' as $$
begin raise exception 'Tick "No spoilers: I haven''t watched ahead" to place a bet.'; end $$;

create or replace function public.place_survival_bet(p_round uuid, p_contestant uuid, p_wager int, p_no_spoilers boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not coalesce(p_no_spoilers, false) then
    raise exception 'Tick "No spoilers: I haven''t watched ahead" to place a bet.';
  end if;
  if public.on_break() then raise exception 'We''re on break. Betting reopens after the holiday.'; end if;
  perform public.place_survival_bet_core(p_round, p_contestant, p_wager);
  update public.survival_bets set no_spoilers_at = now()
  where round_id = p_round and contestant_id = p_contestant and user_id = (select auth.uid());
end $$;

create or replace function public.place_prediction(p_question uuid, p_option int, p_wager int, p_no_spoilers boolean)
returns int language plpgsql security definer set search_path = '' as $$
declare left_ int;
begin
  if not coalesce(p_no_spoilers, false) then
    raise exception 'Tick "No spoilers: I haven''t watched ahead" to place a bet.';
  end if;
  if public.on_break() then raise exception 'We''re on break. Betting reopens after the holiday.'; end if;
  left_ := public.place_prediction_core(p_question, p_option, p_wager);
  update public.predictions set no_spoilers_at = now()
  where question_id = p_question and user_id = (select auth.uid());
  return left_;
end $$;

-- ── Spoiler fraud ─────────────────────────────────────────────
create or replace function public.post_spoiler_fraud(p_user uuid default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Admins only.' using errcode = '42501'; end if;
  insert into public.activity (kind, user_id, body) values ('fraud', p_user,
    case when p_user is null then '🚨 SPOILER FRAUD INVESTIGATION OPENED.'
         else format('🚨 SPOILER FRAUD INVESTIGATION OPENED. Person of interest: %s.', public.display_name_of(p_user)) end);
end $$;

-- ── Results approval: also opens the next round ───────────────
create or replace function public.approve_results(p_through int, p_crown_winner boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare pub int; ep int; has boolean; flagged boolean; out jsonb; nxt uuid; resume timestamptz;
begin
  if not public.is_admin() then raise exception 'Admins only.' using errcode = '42501'; end if;
  if p_through is null or p_through < 1 or p_through > 99 then raise exception 'Choose the last episode you watched.'; end if;
  select published_through into pub from public.season_settings where id = 1 for update;
  for ep in (coalesce(pub, 0) + 1) .. p_through loop
    has := exists (select 1 from public.contestant_results where eliminated_episode = ep);
    flagged := coalesce((select no_eliminations from public.episode_flags where episode = ep), false);
    if has and flagged then
      raise exception 'Episode % is marked "No eliminations" but has eliminations entered. Fix one first.', ep;
    elsif not has and not flagged then
      raise exception 'Episode % has no eliminations entered. If nobody went home, tick "No eliminations this episode" for Episode %.', ep, ep;
    end if;
  end loop;

  out := public.approve_results_core(p_through, p_crown_winner);

  for ep in select f.episode from public.episode_flags f
            where f.no_eliminations and f.episode <= p_through and f.twist_posted_at is null order by f.episode loop
    insert into public.activity (kind, user_id, body) values ('twist', null, format('😱 TWIST: Nobody went home in Episode %s.', ep));
    update public.episode_flags set twist_posted_at = now() where episode = ep;
  end loop;

  -- A round settled: the next unscheduled real round opens now (or when a break ends).
  if jsonb_array_length(coalesce(out -> 'rounds', '[]')) > 0 then
    select r.id into nxt from public.betting_rounds r
    where r.status = 'open' and not r.practice and r.opens_at is null
    order by (select min(e) from unnest(r.episodes) e) limit 1;
    if nxt is not null then
      select case when now() < s.break_ends_at and now() >= coalesce(s.break_starts_at, now()) then s.break_ends_at else now() end
      into resume from public.season_settings s where s.id = 1;
      update public.betting_rounds set opens_at = coalesce(resume, now()) where id = nxt;
      out := out || jsonb_build_object('opened', nxt);
    end if;
  end if;
  return out;
end $$;

-- ── Mega Jackpot tiers: in order, and every change logged ─────
create table if not exists public.jackpot_tier_log (
  id             bigint generated always as identity primary key,
  tier           int not null,
  old_title      text, new_title text,
  old_amount     int,  new_amount int,
  old_closes_at  timestamptz, new_closes_at timestamptz,
  changed_by     uuid,
  changed_at     timestamptz not null default now()
);
alter table public.jackpot_tier_log enable row level security;
drop policy if exists "tier log: admin read" on public.jackpot_tier_log;
create policy "tier log: admin read" on public.jackpot_tier_log for select to authenticated using (public.is_admin());
revoke insert, update, delete on public.jackpot_tier_log from authenticated, anon;

create or replace function public.log_jackpot_tier()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (old.title, old.amount, old.closes_at) is distinct from (new.title, new.amount, new.closes_at) then
    insert into public.jackpot_tier_log (tier, old_title, new_title, old_amount, new_amount, old_closes_at, new_closes_at, changed_by)
    values (new.tier, old.title, new.title, old.amount, new.amount, old.closes_at, new.closes_at, (select auth.uid()));
  end if;
  return new;
end $$;
drop trigger if exists jackpot_tier_log on public.jackpot_tiers;
create trigger jackpot_tier_log after update on public.jackpot_tiers
  for each row execute function public.log_jackpot_tier();

-- Checked at commit, so several tiers can be moved in one go.
create or replace function public.check_jackpot_tier_order()
returns trigger language plpgsql security definer set search_path = '' as $$
declare bad int;
begin
  select a.tier into bad from public.jackpot_tiers a join public.jackpot_tiers b on b.tier = a.tier + 1
  where b.closes_at < a.closes_at limit 1;
  if bad is not null then
    raise exception 'Tier % must not close after tier %. Deadlines run in tier order.', bad, bad + 1;
  end if;
  return null;
end $$;
drop trigger if exists jackpot_tier_order on public.jackpot_tiers;
create constraint trigger jackpot_tier_order after insert or update on public.jackpot_tiers
  deferrable initially deferred for each row execute function public.check_jackpot_tier_order();

-- ── Grants ─────────────────────────────────────────────────────
do $$
declare f text;
begin
  foreach f in array array['public.log_jackpot_tier()', 'public.check_jackpot_tier_order()'] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
  end loop;
  foreach f in array array[
    'public.place_survival_bet(uuid, uuid, int)', 'public.place_survival_bet(uuid, uuid, int, boolean)',
    'public.place_prediction(uuid, int, int)', 'public.place_prediction(uuid, int, int, boolean)',
    'public.post_spoiler_fraud(uuid)', 'public.approve_results(int, boolean)', 'public.my_round(uuid)'] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

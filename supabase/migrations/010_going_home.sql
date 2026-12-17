-- 010: Going Home 💀 bets, sealed picks, lock-time reveals, player names,
--      exit reasons, Mega Jackpot finale reveal, credit-drop roast.
-- Additive and safe to re-run. Settled rounds, existing bets, jackpot
-- tickets and ledger history are not changed.

-- ── Player names (spoiler-free) ───────────────────────────────
alter table public.contestants add column if not exists player_name text;
alter table public.contestants add column if not exists name_source text;
alter table public.contestants add column if not exists exit_reason text;
alter table public.contestants drop constraint if exists contestants_player_name_check;
alter table public.contestants add constraint contestants_player_name_check check (char_length(player_name) <= 80);
alter table public.contestants drop constraint if exists contestants_name_source_check;
alter table public.contestants add constraint contestants_name_source_check check (name_source in ('unverified', 'admin'));
alter table public.contestants drop constraint if exists contestants_exit_reason_check;
alter table public.contestants add constraint contestants_exit_reason_check check (exit_reason in ('eliminated', 'quit', 'medical'));
grant update (player_name, name_source, exit_reason) on public.contestants to authenticated;

-- How a contestant left: quit counts as eliminated; medical / production removal voids Going Home bets.
alter table public.contestant_results add column if not exists exit_reason text not null default 'eliminated';
alter table public.contestant_results drop constraint if exists contestant_results_exit_reason_check;
alter table public.contestant_results add constraint contestant_results_exit_reason_check
  check (exit_reason in ('eliminated', 'quit', 'medical'));

-- ── Feed posts that must appear once (or be updated in place) ─
alter table public.activity add column if not exists ref text;
create unique index if not exists activity_kind_ref_key on public.activity (kind, ref) where ref is not null;

alter table public.ledger drop constraint if exists ledger_kind_check;
alter table public.ledger add constraint ledger_kind_check check (kind in
  ('start', 'prediction', 'champion', 'bailout', 'adjustment', 'survival', 'jackpot', 'transfer', 'attendance', 'snacks', 'going_home'));

alter table public.betting_rounds add column if not exists is_finale boolean not null default false;
alter table public.betting_rounds add column if not exists lock_posted_at timestamptz;
grant update (is_finale) on public.betting_rounds to authenticated;
-- Rounds that locked before this migration don't get retroactive reveal posts.
update public.betting_rounds set lock_posted_at = coalesce(lock_posted_at, now())
where closes_at is not null and closes_at <= now() and lock_posted_at is null;

alter table public.season_settings add column if not exists jackpot_revealed_at timestamptz;

-- ── Going Home bets ───────────────────────────────────────────
create table if not exists public.going_home_bets (
  id             uuid primary key default gen_random_uuid(),
  round_id       uuid not null references public.betting_rounds (id) on delete restrict,
  user_id        uuid not null references public.profiles (id) on delete cascade,
  contestant_id  uuid not null references public.contestants (id) on delete restrict,
  wager          int not null check (wager > 0),
  outcome        text check (outcome in ('won', 'lost', 'void')),
  payout         int,             -- net change at settlement: +share, -wager, or 0
  no_spoilers_at timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (round_id, user_id, contestant_id)
);
alter table public.going_home_bets enable row level security;
-- Same privacy as survival bets: yours, or anyone's once the round has locked.
drop policy if exists "going home: read" on public.going_home_bets;
create policy "going home: read" on public.going_home_bets for select to authenticated using (
  user_id = (select auth.uid()) or public.is_admin()
  or exists (select 1 from public.betting_rounds r where r.id = round_id
             and (r.status <> 'open' or (r.closes_at is not null and r.closes_at <= now()))));
revoke insert, update, delete on public.going_home_bets from authenticated, anon;
grant select on public.going_home_bets to authenticated;
drop trigger if exists going_home_block_removed on public.going_home_bets;
create trigger going_home_block_removed before insert or update on public.going_home_bets
  for each row execute function public.block_removed_member();

-- Episodes can't change under existing bets of either kind.
create or replace function public.guard_round_edit()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.episodes is distinct from old.episodes and (
       exists (select 1 from public.survival_bets where round_id = old.id and coalesce(outcome, '') <> 'void')
    or exists (select 1 from public.going_home_bets where round_id = old.id and coalesce(outcome, '') <> 'void')) then
    raise exception 'People have already bet on these episodes. Void and refund the round, then create a new one.';
  end if;
  if old.status <> 'open' and (new.opens_at is distinct from old.opens_at or new.closes_at is distinct from old.closes_at
     or new.paused is distinct from old.paused) then
    raise exception 'This round is already settled.';
  end if;
  return new;
end $$;

-- Allowance and available balance count Going Home wagers too.
create or replace function public.round_spent(p_round uuid, p_user uuid, p_except uuid default null)
returns int language sql stable security definer set search_path = '' as $$
  select (select coalesce(sum(wager), 0) from public.survival_bets
          where round_id = p_round and user_id = p_user and coalesce(outcome, '') <> 'void'
            and (p_except is null or id <> p_except))::int
       + (select coalesce(sum(wager), 0) from public.going_home_bets
          where round_id = p_round and user_id = p_user and coalesce(outcome, '') <> 'void'
            and (p_except is null or id <> p_except))::int
       + (select coalesce(sum(p.wager), 0) from public.predictions p join public.questions q on q.id = p.question_id
          where q.round_id = p_round and p.user_id = p_user and coalesce(p.outcome, '') <> 'void'
            and (p_except is null or q.id <> p_except))::int;
$$;

create or replace function public.pending_stake(p_user uuid, p_except uuid default null)
returns int language sql stable security definer set search_path = '' as $$
  select (select coalesce(sum(p.wager), 0) from public.predictions p
          join public.questions q on q.id = p.question_id
          where p.user_id = p_user and q.status = 'open' and p.outcome is null
            and not public.is_practice(q.round_id)
            and (p_except is null or p.question_id <> p_except))::int
       + (select coalesce(sum(b.wager), 0) from public.survival_bets b
          where b.user_id = p_user and b.outcome is null
            and not public.is_practice(b.round_id)
            and (p_except is null or b.id <> p_except))::int
       + (select coalesce(sum(g.wager), 0) from public.going_home_bets g
          where g.user_id = p_user and g.outcome is null
            and not public.is_practice(g.round_id)
            and (p_except is null or g.id <> p_except))::int;
$$;

create or replace function public.contestant_tag(p_contestant uuid)
returns text language sql stable security definer set search_path = '' as $$
  select coalesce('#' || c.number || ' ', '') || coalesce(nullif(c.country, ''), c.name)
  from public.contestants c where c.id = p_contestant;
$$;

-- "💸 Name just placed n bets in Round X." One post per player per round, kept up to date.
create or replace function public.post_bet_teaser(p_round uuid, p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare n int; rname text; k text := 'bets:' || p_round || ':' || p_user;
begin
  select name into rname from public.betting_rounds where id = p_round;
  n := (select count(*) from public.survival_bets where round_id = p_round and user_id = p_user and coalesce(outcome, '') <> 'void')
     + (select count(*) from public.going_home_bets where round_id = p_round and user_id = p_user and coalesce(outcome, '') <> 'void');
  if n = 0 then
    delete from public.activity where kind = 'bets' and ref = k;
    return;
  end if;
  insert into public.activity (kind, user_id, body, ref)
  values ('bets', p_user, format('💸 %s just placed %s bet%s in %s. Picks revealed at lock.',
          public.display_name_of(p_user), n, case when n = 1 then '' else 's' end, rname), k)
  on conflict (kind, ref) where ref is not null
  do update set body = excluded.body, created_at = now();
end $$;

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
  perform public.post_bet_teaser(p_round, (select auth.uid()));
end $$;

create or replace function public.cancel_survival_bet(p_round uuid, p_contestant uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); r public.betting_rounds;
begin
  if uid is null then raise exception 'Sign in first.' using errcode = '42501'; end if;
  select * into r from public.betting_rounds where id = p_round;
  if not found or not public.round_accepting(r) or public.on_break() then raise exception 'The markets are officially closed.'; end if;
  delete from public.survival_bets where round_id = p_round and user_id = uid and contestant_id = p_contestant and outcome is null;
  perform public.post_bet_teaser(p_round, uid);
end $$;

create or replace function public.place_going_home(p_round uuid, p_contestant uuid, p_wager int, p_no_spoilers boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); r public.betting_rounds; existing public.going_home_bets;
begin
  if uid is null then raise exception 'Sign in first.' using errcode = '42501'; end if;
  if not coalesce(p_no_spoilers, false) then
    raise exception 'Tick "No spoilers: I haven''t watched ahead" to place a bet.';
  end if;
  if public.on_break() then raise exception 'We''re on break. Betting reopens after the holiday.'; end if;
  perform 1 from public.profiles where id = uid for update;          -- serialize this player's money
  select * into r from public.betting_rounds where id = p_round for share;
  if not found then raise exception 'Round not found.'; end if;
  if not r.survival_enabled then raise exception 'Going Home markets are closed for this round.'; end if;
  if not exists (select 1 from public.contestants where id = p_contestant and status = 'active') then
    raise exception 'That contestant is not eligible.';
  end if;
  select * into existing from public.going_home_bets
   where round_id = p_round and user_id = uid and contestant_id = p_contestant;
  if existing.id is null and (select count(*) from public.going_home_bets
      where round_id = p_round and user_id = uid and coalesce(outcome, '') <> 'void') >= 3 then
    raise exception 'Maximum three Going Home bets per round.';
  end if;
  perform public.check_round_wager(r, uid, p_wager, existing.id);
  insert into public.going_home_bets (round_id, user_id, contestant_id, wager, no_spoilers_at)
  values (p_round, uid, p_contestant, p_wager, now())
  on conflict (round_id, user_id, contestant_id)
  do update set wager = excluded.wager, no_spoilers_at = now(), updated_at = now();
  perform public.post_bet_teaser(p_round, uid);
end $$;

create or replace function public.cancel_going_home(p_round uuid, p_contestant uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); r public.betting_rounds;
begin
  if uid is null then raise exception 'Sign in first.' using errcode = '42501'; end if;
  select * into r from public.betting_rounds where id = p_round;
  if not found or not public.round_accepting(r) or public.on_break() then raise exception 'The markets are officially closed.'; end if;
  delete from public.going_home_bets where round_id = p_round and user_id = uid and contestant_id = p_contestant and outcome is null;
  perform public.post_bet_teaser(p_round, uid);
end $$;

create or replace function public.void_going_home_bet(p_bet uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Admins only.' using errcode = '42501'; end if;
  update public.going_home_bets set outcome = 'void', payout = 0, updated_at = now() where id = p_bet and outcome is null;
end $$;

-- The pot as it stands (total wagered, no picks) for live payout estimates.
create or replace function public.going_home_pot(p_round uuid)
returns int language sql stable security definer set search_path = '' as $$
  select coalesce(sum(wager), 0)::int from public.going_home_bets
  where round_id = p_round and coalesce(outcome, '') <> 'void' and (select auth.uid()) is not null;
$$;

-- Outcomes and pool payouts for a round's open Going Home bets.
--  p_out not null  → practice: those contestants went home.
--  p_staged        → preview: use staged results through p_through as well.
-- Winners get their stake back plus a share of the losing stakes in proportion
-- to their wager (rounded down; the leftover goes to the largest winning
-- wager). Nobody wins → everyone is refunded.
create or replace function public.going_home_outcomes(p_round uuid, p_out uuid[] default null,
                                                      p_staged boolean default false, p_through int default 0)
returns table (id uuid, user_id uuid, contestant_id uuid, wager int, outcome text, payout int)
language sql stable security definer set search_path = '' as $$
  with r as (
    select (select min(e) from unnest(b.episodes) e) as minep, (select max(e) from unnest(b.episodes) e) as maxep
    from public.betting_rounds b where b.id = p_round),
  base as (
    select g.id, g.user_id, g.contestant_id, g.wager, g.created_at,
      case
        when p_out is not null then case when g.contestant_id = any (p_out) then 'won' else 'lost' end
        when x.ep is null or x.ep > r.maxep then 'lost'
        when x.ep < r.minep then 'void'
        when x.reason = 'medical' then 'void'
        else 'won' end as res
    from public.going_home_bets g cross join r
    left join lateral (
      select coalesce(case when p_staged then cr.eliminated_episode end,
                      case when c.status = 'eliminated' then c.eliminated_episode end) as ep,
             coalesce(case when p_staged then cr.exit_reason end, c.exit_reason, 'eliminated') as reason
      from public.contestants c
      left join public.contestant_results cr on cr.contestant_id = c.id and p_staged and cr.eliminated_episode <= p_through
      where c.id = g.contestant_id) x on true
    where g.round_id = p_round and g.outcome is null),
  pot as (
    select coalesce(sum(b.wager) filter (where b.res = 'lost'), 0)::bigint as lost_sum,
           coalesce(sum(b.wager) filter (where b.res = 'won'), 0)::bigint as win_sum from base b),
  shared as (
    select b.*, case when b.res = 'won' and p.win_sum > 0 then (p.lost_sum * b.wager / p.win_sum)::int else 0 end as share,
           p.lost_sum, p.win_sum,
           row_number() over (order by (b.res = 'won') desc, b.wager desc, b.created_at, b.id) as rk
    from base b cross join pot p),
  totals as (select coalesce(sum(s.share), 0)::bigint as paid from shared s)
  select s.id, s.user_id, s.contestant_id, s.wager,
    case when s.win_sum = 0 and s.res = 'lost' then 'void' else s.res end,
    (case when s.win_sum = 0 then 0
          when s.res = 'won' then s.share + case when s.rk = 1 then (s.lost_sum - t.paid)::int else 0 end
          when s.res = 'lost' then -s.wager
          else 0 end)::int
  from shared s cross join totals t;
$$;

create or replace function public.settle_going_home(p_round uuid, p_out uuid[] default null)
returns int language plpgsql security definer set search_path = '' as $$
declare o record; n int := 0; practice boolean := public.is_practice(p_round);
begin
  for o in select * from public.going_home_outcomes(p_round, p_out) loop
    if not practice and o.payout <> 0 then
      insert into public.ledger (user_id, amount, kind, ref)
      values (o.user_id, o.payout, 'going_home', o.id::text)
      on conflict (user_id, kind, ref) do nothing;
    end if;
    update public.going_home_bets set outcome = o.outcome, payout = o.payout, updated_at = now()
    where id = o.id and outcome is null;
    n := n + 1;
  end loop;
  return n;
end $$;

-- ── Lock time: reveal picks, call out hedgers ─────────────────
create or replace function public.sweep_round_locks()
returns int language plpgsql security definer set search_path = '' as $$
declare rd public.betting_rounds; p record; h record; n int := 0; picks text;
begin
  for rd in select * from public.betting_rounds
            where lock_posted_at is null and closes_at is not null and closes_at <= now()
              and status in ('open', 'settled')
            for update skip locked loop
    for p in select u.user_id from (
               select b.user_id from public.survival_bets b where b.round_id = rd.id and coalesce(b.outcome, '') <> 'void'
               union select g.user_id from public.going_home_bets g where g.round_id = rd.id and coalesce(g.outcome, '') <> 'void') u loop
      picks := concat_ws(' · ',
        (select '✅ Survives: ' || string_agg(public.contestant_tag(b.contestant_id) || ' (' || b.wager || ')', ', ' order by b.wager desc)
         from public.survival_bets b where b.round_id = rd.id and b.user_id = p.user_id and coalesce(b.outcome, '') <> 'void'),
        (select '💀 Going Home: ' || string_agg(public.contestant_tag(g.contestant_id) || ' (' || g.wager || ')', ', ' order by g.wager desc)
         from public.going_home_bets g where g.round_id = rd.id and g.user_id = p.user_id and coalesce(g.outcome, '') <> 'void'));
      insert into public.activity (kind, user_id, body, ref)
      values ('picks', p.user_id, format('📣 PICKS ARE IN: %s, %s. %s', public.display_name_of(p.user_id), rd.name, picks),
              'picks:' || rd.id || ':' || p.user_id)
      on conflict (kind, ref) where ref is not null do nothing;
    end loop;
    for h in select b.user_id, b.contestant_id from public.survival_bets b
             join public.going_home_bets g on g.round_id = b.round_id and g.user_id = b.user_id and g.contestant_id = b.contestant_id
             where b.round_id = rd.id and coalesce(b.outcome, '') <> 'void' and coalesce(g.outcome, '') <> 'void' loop
      insert into public.activity (kind, user_id, body, ref)
      values ('hedge', h.user_id, format('🧐 HEDGE ALERT: %s hedged on %s. Coward.', public.display_name_of(h.user_id), public.contestant_tag(h.contestant_id)),
              'hedge:' || rd.id || ':' || h.user_id || ':' || h.contestant_id)
      on conflict (kind, ref) where ref is not null do nothing;
    end loop;
    update public.betting_rounds set lock_posted_at = now() where id = rd.id;
    n := n + 1;
  end loop;
  return n;
end $$;

-- ── Mega Jackpot: sealed until the finale ─────────────────────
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
    format('🎟️🔒 %s just locked in a %s Mega Jackpot ticket for %s BB. Pick sealed until the finale.',
           public.display_name_of(uid), t.title, to_char(t.amount, 'FM999,999')));
  return t.amount;
end $$;

-- Picks AND alive/eliminated status: owner and admins only until the finale reveal.
create or replace function public.jackpot_board()
returns table (user_id uuid, jackpot int, title text, tier int, status text, contestant text, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select t.user_id, t.jackpot, t.title, t.tier,
    case when t.user_id = (select auth.uid()) or public.is_admin()
           or (select s.jackpot_revealed_at is not null from public.season_settings s where s.id = 1)
         then c.status end,
    case when t.user_id = (select auth.uid()) or public.is_admin()
           or (select s.jackpot_revealed_at is not null from public.season_settings s where s.id = 1)
         then c.name end,
    t.created_at
  from public.jackpot_tickets t join public.contestants c on c.id = t.contestant_id
  where (select auth.uid()) is not null
    and exists (select 1 from public.profiles p where p.id = t.user_id and p.removed_at is null);
$$;

create or replace function public.reveal_jackpot()
returns void language plpgsql security definer set search_path = '' as $$
declare body text;
begin
  update public.season_settings set jackpot_revealed_at = coalesce(jackpot_revealed_at, now()) where id = 1;
  select '🏆 MEGA JACKPOT REVEAL' || E'\n' || coalesce(string_agg(
           format('%s: %s (%s, %s BB)%s', public.display_name_of(t.user_id), public.contestant_tag(t.contestant_id),
                  t.title, to_char(t.jackpot, 'FM999,999'), case when c.status = 'eliminated' then ' 🕯️' else ' ✅' end),
           E'\n' order by t.jackpot desc, t.created_at), 'No tickets were sold.')
  into body
  from public.jackpot_tickets t join public.contestants c on c.id = t.contestant_id
  where exists (select 1 from public.profiles p where p.id = t.user_id and p.removed_at is null);
  insert into public.activity (kind, user_id, body, ref) values ('reveal', null, body, 'jackpot-reveal')
  on conflict (kind, ref) where ref is not null do nothing;
end $$;

-- ── Approval: Going Home, exit reasons, sealed collapses, finale ─
create or replace function public.approve_results(p_through int, p_crown_winner boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare pub int; ep int; has boolean; flagged boolean; out jsonb; nxt uuid; resume timestamptz; rid uuid; finale boolean := false;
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

  perform public.sweep_round_locks();             -- picks are revealed before anything settles
  out := public.approve_results_core(p_through, p_crown_winner);

  -- Publish how each contestant left (quit / medical) alongside the elimination.
  update public.contestants c set exit_reason = cr.exit_reason
  from public.contestant_results cr
  where cr.contestant_id = c.id and c.status = 'eliminated' and c.exit_reason is distinct from cr.exit_reason;

  -- Jackpot picks stay sealed: collapse posts name the player, not the pick.
  update public.activity a set body = format('A retirement plan has collapsed: %s''s %s BB Mega Jackpot pick has been eliminated. The pick stays sealed until the finale.',
         public.display_name_of(a.user_id), to_char(t.jackpot, 'FM999,999'))
  from public.jackpot_tickets t
  where a.kind = 'collapse' and a.created_at = now() and t.user_id = a.user_id
    and (select s.jackpot_revealed_at from public.season_settings s where s.id = 1) is null;

  for rid in select (jsonb_array_elements_text(coalesce(out -> 'rounds', '[]')))::uuid loop
    perform public.settle_going_home(rid);
    if (select is_finale from public.betting_rounds where id = rid) then finale := true; end if;
  end loop;
  if finale then perform public.reveal_jackpot(); end if;

  for ep in select f.episode from public.episode_flags f
            where f.no_eliminations and f.episode <= p_through and f.twist_posted_at is null order by f.episode loop
    insert into public.activity (kind, user_id, body) values ('twist', null, format('😱 TWIST: Nobody went home in Episode %s.', ep));
    update public.episode_flags set twist_posted_at = now() where episode = ep;
  end loop;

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

-- Preview adds the Going Home settlement for rounds that would settle.
do $$ begin
  if to_regprocedure('public.preview_results_core(integer)') is null then
    alter function public.preview_results(integer) rename to preview_results_core;
  end if;
end $$;
revoke execute on function public.preview_results_core(integer) from public, anon, authenticated;
create or replace function public.preview_results(p_through int)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare out jsonb;
begin
  if not public.is_admin() then raise exception 'Admins only.' using errcode = '42501'; end if;
  out := public.preview_results_core(p_through);
  return out || jsonb_build_object('going_home', coalesce((
    select jsonb_agg(jsonb_build_object('id', o.id, 'round', rd.name, 'player', public.display_name_of(o.user_id),
             'contestant', public.contestant_tag(o.contestant_id), 'wager', o.wager, 'outcome', o.outcome, 'payout', o.payout)
           order by rd.name, o.outcome, o.payout desc)
    from public.betting_rounds rd
    cross join lateral public.going_home_outcomes(rd.id, null, true, p_through) o
    where rd.status = 'open' and not rd.practice and (select max(e) from unnest(rd.episodes) e) <= p_through), '[]'));
end $$;

-- Practice rounds: Going Home outcomes too, never any ledger rows.
do $$ begin
  if to_regprocedure('public.finish_practice_round_core(uuid, uuid[])') is null then
    alter function public.finish_practice_round(uuid, uuid[]) rename to finish_practice_round_core;
  end if;
  if to_regprocedure('public.void_round_core(uuid)') is null then
    alter function public.void_round(uuid) rename to void_round_core;
  end if;
  if to_regprocedure('public.send_bb_core(uuid, integer, text)') is null then
    alter function public.send_bb(uuid, integer, text) rename to send_bb_core;
  end if;
end $$;
revoke execute on function public.finish_practice_round_core(uuid, uuid[]) from public, anon, authenticated;
revoke execute on function public.void_round_core(uuid) from public, anon, authenticated;
revoke execute on function public.send_bb_core(uuid, integer, text) from public, anon, authenticated;

create or replace function public.finish_practice_round(p_round uuid, p_out uuid[] default '{}')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if not public.is_admin() then raise exception 'Admins only.' using errcode = '42501'; end if;
  if not public.is_practice(p_round) then raise exception 'That is not a practice round.'; end if;
  perform public.sweep_round_locks();
  n := public.settle_going_home(p_round, coalesce(p_out, '{}'));
  return public.finish_practice_round_core(p_round, p_out) || jsonb_build_object('going_home_settled', n);
end $$;

create or replace function public.void_round(p_round uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare out jsonb; n int;
begin
  out := public.void_round_core(p_round);             -- checks admin + open round
  update public.going_home_bets set outcome = 'void', payout = 0, updated_at = now() where round_id = p_round and outcome is null;
  get diagnostics n = row_count;
  return out || jsonb_build_object('going_home_refunded', n);
end $$;

-- ── BeastPay: roast the sender when their credit tier drops ───
create or replace function public.send_bb(p_to uuid, p_amount int, p_memo text)
returns int language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); before_ text; after_ text; left_ int;
        rank_order text[] := array['F', 'D', 'CCC', 'BBB', 'A', 'AA', 'AAA'];
begin
  before_ := public.credit_rating(public.balance_of(uid));
  left_ := public.send_bb_core(p_to, p_amount, p_memo);
  after_ := public.credit_rating(public.balance_of(uid));
  if array_position(rank_order, after_) < array_position(rank_order, before_) then
    insert into public.activity (kind, user_id, body) values ('downgrade', uid,
      format('📉 %s''s credit just dropped to %s. Generosity is not a financial strategy.', public.display_name_of(uid), after_));
  end if;
  return left_;
end $$;

-- ── Grants ─────────────────────────────────────────────────────
do $$
declare f text;
begin
  foreach f in array array[
    'public.post_bet_teaser(uuid, uuid)', 'public.going_home_outcomes(uuid, uuid[], boolean, int)',
    'public.settle_going_home(uuid, uuid[])', 'public.reveal_jackpot()', 'public.contestant_tag(uuid)'] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
  end loop;
  foreach f in array array[
    'public.place_going_home(uuid, uuid, int, boolean)', 'public.cancel_going_home(uuid, uuid)',
    'public.void_going_home_bet(uuid)', 'public.going_home_pot(uuid)', 'public.sweep_round_locks()',
    'public.place_survival_bet(uuid, uuid, int, boolean)', 'public.cancel_survival_bet(uuid, uuid)',
    'public.lock_jackpot_ticket(uuid)', 'public.jackpot_board()', 'public.approve_results(int, boolean)',
    'public.preview_results(int)', 'public.finish_practice_round(uuid, uuid[])', 'public.void_round(uuid)',
    'public.send_bb(uuid, int, text)'] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

-- ═════════════════════════════════════════════════════════════
-- 004 — Practice rounds + removing / deleting members
-- Additive and safe to re-run. Run after 003_economy.sql.
--
--   • Practice rounds are play money: bets and results work like a real
--     round, but nothing ever reaches the ledger, so balances, the
--     leaderboard and BeastCredit never move. Prop bets only.
--   • "Remove" hides a member everywhere, blocks them from betting and
--     (where Supabase allows it) from signing in. Their settled history
--     stays, so nobody else's results change. Fully reversible.
--   • "Delete forever" erases the account and everything it did.
-- ═════════════════════════════════════════════════════════════

-- ── Columns ────────────────────────────────────────────────────
alter table public.betting_rounds add column if not exists practice boolean not null default false;
alter table public.profiles add column if not exists removed_at timestamptz;
-- (practice is set when a round is created and never changed: it is not
--  in the column UPDATE grant from 003.)

create or replace function public.is_practice(p_round uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select practice from public.betting_rounds where id = p_round), false);
$$;

create or replace function public.is_removed(p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select removed_at is not null from public.profiles where id = p_user), false);
$$;

-- Practice rounds carry no survival markets (those need real eliminations).
create or replace function public.practice_round_rules()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.practice then new.survival_enabled := false; end if;
  return new;
end $$;
drop trigger if exists rounds_practice on public.betting_rounds;
create trigger rounds_practice before insert or update on public.betting_rounds
  for each row execute function public.practice_round_rules();

-- Removed members can't bet, lock a ticket, send or receive BeastPay.
create or replace function public.block_removed_member()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_table_name = 'transfers' then
    if public.is_removed(new.from_user) or public.is_removed(new.to_user) then
      raise exception 'That account has been removed by the Commissioner.';
    end if;
  elsif public.is_removed(new.user_id) then
    raise exception 'That account has been removed by the Commissioner.';
  end if;
  return new;
end $$;
drop trigger if exists survival_block_removed on public.survival_bets;
create trigger survival_block_removed before insert or update of wager on public.survival_bets
  for each row execute function public.block_removed_member();
drop trigger if exists predictions_block_removed on public.predictions;
create trigger predictions_block_removed before insert or update of wager, option_index on public.predictions
  for each row execute function public.block_removed_member();
drop trigger if exists tickets_block_removed on public.jackpot_tickets;
create trigger tickets_block_removed before insert on public.jackpot_tickets
  for each row execute function public.block_removed_member();
drop trigger if exists transfers_block_removed on public.transfers;
create trigger transfers_block_removed before insert on public.transfers
  for each row execute function public.block_removed_member();

-- Removed members disappear for everyone except admins (and themselves).
drop policy if exists "profiles: members read" on public.profiles;
create policy "profiles: members read" on public.profiles
  for select to authenticated using (removed_at is null or id = (select auth.uid()) or public.is_admin());
drop policy if exists "activity: members read" on public.activity;
create policy "activity: members read" on public.activity for select to authenticated
  using (user_id is null or not public.is_removed(user_id) or public.is_admin());

-- ── Existing functions, updated (practice + removed members) ───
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
            and (p_except is null or b.id <> p_except))::int;
$$;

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
  if not exists (select 1 from public.profiles pr where pr.removed_at is null and not exists
      (select 1 from public.round_entries e where e.round_id = p_round and e.user_id = pr.id)) then
    return;
  end if;
  select * into s from public.season_settings where id = 1;
  perform pg_advisory_xact_lock(hashtext('round-entries:' || p_round));
  for p in select pr.id from public.profiles pr
           where pr.removed_at is null and not exists (select 1 from public.round_entries e where e.round_id = p_round and e.user_id = pr.id)
  loop
    bal := public.balance_of(p.id);
    topup := case when r.practice then 0 else greatest(0, s.bailout_floor - bal) end;   -- no bailouts for practice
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

create or replace function public.resolve_question(p_question uuid, p_correct int)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare q public.questions; won int := 0; lost int := 0; voided int := 0; practice boolean;
begin
  if not public.is_admin() then raise exception 'Admins only.' using errcode = '42501'; end if;
  select * into q from public.questions where id = p_question for update;
  if not found then raise exception 'Question not found.'; end if;
  if q.status <> 'open' then raise exception 'This question was already settled.'; end if;
  practice := public.is_practice(q.round_id);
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
  if not practice then   -- practice rounds are play money: outcomes only, no ledger rows
    insert into public.ledger (user_id, amount, kind, ref)
    select p.user_id, case when p.option_index = p_correct then p.wager else -p.wager end, 'prediction', p_question::text
    from public.predictions p where p.question_id = p_question and p.outcome is null
    on conflict (user_id, kind, ref) do nothing;
  end if;
  update public.predictions set outcome = case when option_index = p_correct then 'won' else 'lost' end
  where question_id = p_question and outcome is null;
  select count(*) filter (where outcome = 'won'), count(*) filter (where outcome = 'lost') into won, lost
  from public.predictions where question_id = p_question;
  update public.questions set status = 'resolved', correct_option = p_correct, resolved_at = now() where id = p_question;
  return jsonb_build_object('won', won, 'lost', lost, 'void', 0);
end $$;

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
    select * from public.betting_rounds where status = 'open' and not practice and (select max(e) from unnest(episodes) e) <= p_through),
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
  for rd in select * from public.betting_rounds where status = 'open' and not practice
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
  from public.ledger l where (select auth.uid()) is not null
    and exists (select 1 from public.profiles p where p.id = l.user_id and p.removed_at is null);
$$;

create or replace function public.jackpot_board()
returns table (user_id uuid, jackpot int, title text, tier int, status text, contestant text, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select t.user_id, t.jackpot, t.title, t.tier, c.status,
    case when t.user_id = (select auth.uid()) or public.is_admin()
           or not exists (select 1 from public.jackpot_tiers where closes_at > now())
         then c.name end,
    t.created_at
  from public.jackpot_tickets t join public.contestants c on c.id = t.contestant_id
  where (select auth.uid()) is not null
    and exists (select 1 from public.profiles p where p.id = t.user_id and p.removed_at is null);
$$;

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
  where (select auth.uid()) is not null and p.removed_at is null;
$$;

create or replace function public.public_faces()
returns setof text language sql stable security definer set search_path = '' as $$
  select avatar_url from public.profiles
  where photo_approved and avatar_url is not null and removed_at is null
  order by created_at
  limit 30;
$$;

-- Finish a practice round: close it, refund (void) any prop still open,
-- mark it settled. Nothing touches the ledger.
create or replace function public.settle_practice_round(p_round uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.betting_rounds; n int;
begin
  if not public.is_admin() then raise exception 'Admins only.' using errcode = '42501'; end if;
  select * into r from public.betting_rounds where id = p_round for update;
  if not found or not r.practice then raise exception 'That is not a practice round.'; end if;
  if r.status <> 'open' then raise exception 'This round is already settled.'; end if;
  if r.closes_at is null or r.closes_at > now() then
    update public.betting_rounds set closes_at = now() where id = p_round;
  end if;
  update public.predictions p set outcome = 'void' from public.questions q
   where q.id = p.question_id and q.round_id = p_round and p.outcome is null;
  get diagnostics n = row_count;
  update public.questions set status = 'void', resolved_at = now() where round_id = p_round and status = 'open';
  update public.betting_rounds set status = 'settled', settled_at = now() where id = p_round;
  return jsonb_build_object('refunded', n);
end $$;

-- ── Members: remove / restore, and delete forever ─────────────
-- Returns true when sign-in was blocked too (Supabase's banned_until);
-- false when only the in-app removal applied.
create or replace function public.set_member_removed(p_user uuid, p_removed boolean)
returns boolean language plpgsql security definer set search_path = '' as $$
declare target public.profiles; blocked boolean := false;
begin
  if not public.is_admin() then raise exception 'Admins only.' using errcode = '42501'; end if;
  if p_user = (select auth.uid()) then raise exception 'You can''t remove yourself.'; end if;
  select * into target from public.profiles where id = p_user for update;
  if not found then raise exception 'Member not found.'; end if;
  if target.is_admin then raise exception 'Take away their admin access first.'; end if;
  update public.profiles set removed_at = case when p_removed then coalesce(removed_at, now()) end where id = p_user;
  begin
    update auth.users set banned_until = case when p_removed then now() + interval '100 years' end where id = p_user;
    blocked := true;
  exception when others then
    blocked := false;
  end;
  return blocked;
end $$;

create or replace function public.delete_member_forever(p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare target public.profiles;
begin
  if not public.is_admin() then raise exception 'Admins only.' using errcode = '42501'; end if;
  if p_user = (select auth.uid()) then raise exception 'You can''t delete yourself.'; end if;
  select * into target from public.profiles where id = p_user;
  if not found then raise exception 'Member not found.'; end if;
  if target.is_admin then raise exception 'Take away their admin access first.'; end if;
  -- Everything they own (bets, ledger, ticket, BeastPay, RSVPs) cascades.
  delete from auth.users where id = p_user;
  if not found then delete from public.profiles where id = p_user; end if;
end $$;

-- ── Grants ─────────────────────────────────────────────────────
revoke execute on function public.is_practice(uuid) from public, anon, authenticated;
revoke execute on function public.practice_round_rules() from public, anon, authenticated;
revoke execute on function public.block_removed_member() from public, anon, authenticated;
grant execute on function public.is_removed(uuid) to authenticated;
revoke execute on function public.is_removed(uuid) from public, anon;
do $$
declare f text;
begin
  foreach f in array array['public.settle_practice_round(uuid)', 'public.set_member_removed(uuid, boolean)',
                           'public.delete_member_forever(uuid)']
  loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

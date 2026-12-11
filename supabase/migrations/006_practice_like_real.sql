-- ═════════════════════════════════════════════════════════════
-- 006 — Practice rounds work exactly like real rounds
-- Additive and safe to re-run. Run after 005_spoilers_reminders.sql.
--
--   • Survival bets are allowed in practice rounds again.
--   • Finishing a practice round takes the Commissioner's pretend
--     eliminations ("who's out in the practice") and settles survival bets
--     against them. Real contestant statuses are never touched, and
--     nothing reaches the ledger (play money).
--   • practice_standings(): how everyone would have done, once settled.
-- ═════════════════════════════════════════════════════════════

drop trigger if exists rounds_practice on public.betting_rounds;
alter table public.betting_rounds add column if not exists practice_out uuid[];

create or replace function public.finish_practice_round(p_round uuid, p_out uuid[] default '{}')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.betting_rounds; n_props int; n_surv int;
begin
  if not public.is_admin() then raise exception 'Admins only.' using errcode = '42501'; end if;
  select * into r from public.betting_rounds where id = p_round for update;
  if not found or not r.practice then raise exception 'That is not a practice round.'; end if;
  if r.status <> 'open' then raise exception 'This round is already settled.'; end if;
  if r.closes_at is null or r.closes_at > now() then
    update public.betting_rounds set closes_at = now() where id = p_round;
  end if;
  -- Survival: out in the practice = lost, everyone else survived = won.
  update public.survival_bets set
    outcome = case when contestant_id = any (coalesce(p_out, '{}')) then 'lost' else 'won' end,
    updated_at = now()
  where round_id = p_round and outcome is null;
  get diagnostics n_surv = row_count;
  -- Props nobody answered are refunded.
  update public.predictions p set outcome = 'void' from public.questions q
   where q.id = p.question_id and q.round_id = p_round and p.outcome is null;
  get diagnostics n_props = row_count;
  update public.questions set status = 'void', resolved_at = now() where round_id = p_round and status = 'open';
  update public.betting_rounds set status = 'settled', settled_at = now(), practice_out = coalesce(p_out, '{}')
   where id = p_round;
  return jsonb_build_object('survival_settled', n_surv, 'refunded', n_props);
end $$;

-- The older one-step finish (no eliminations) now goes through the same path.
create or replace function public.settle_practice_round(p_round uuid)
returns jsonb language sql security definer set search_path = '' as $$
  select public.finish_practice_round(p_round, '{}');
$$;

-- How everyone would have done in a settled practice round.
create or replace function public.practice_standings(p_round uuid)
returns table (user_id uuid, name text, net int, bets int)
language sql stable security definer set search_path = '' as $$
  with r as (select * from public.betting_rounds where id = p_round and practice and status = 'settled'),
  rows as (
    select b.user_id, case b.outcome when 'won' then b.wager when 'lost' then -b.wager else 0 end as amt
    from public.survival_bets b join r on r.id = b.round_id where coalesce(b.outcome, '') <> 'void'
    union all
    select p.user_id, case p.outcome when 'won' then p.wager when 'lost' then -p.wager else 0 end
    from public.predictions p join public.questions q on q.id = p.question_id join r on r.id = q.round_id
    where coalesce(p.outcome, '') <> 'void')
  select x.user_id, public.display_name_of(x.user_id), sum(x.amt)::int, count(*)::int
  from rows x join public.profiles pr on pr.id = x.user_id and pr.removed_at is null
  where (select auth.uid()) is not null
  group by x.user_id order by 3 desc, 2;
$$;

revoke execute on function public.finish_practice_round(uuid, uuid[]) from public, anon;
grant execute on function public.finish_practice_round(uuid, uuid[]) to authenticated;
revoke execute on function public.practice_standings(uuid) from public, anon;
grant execute on function public.practice_standings(uuid) to authenticated;

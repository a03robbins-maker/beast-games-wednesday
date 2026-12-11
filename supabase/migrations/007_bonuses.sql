-- ═════════════════════════════════════════════════════════════
-- 007 — Attendance and snack bonuses
-- Additive and safe to re-run. Run after 006_practice_like_real.sql.
--
--   • When the Commissioner marks someone "attended" for a watch night they
--     get the attendance bonus (default 100 BB); "brought snacks" pays the
--     snack bonus (default 50 BB). Unticking takes it back.
--   • The ledger stays append-only: each change adds a correcting row, so a
--     bonus can never be paid twice for the same night.
-- ═════════════════════════════════════════════════════════════

alter table public.attendance add column if not exists brought_snacks boolean not null default false;
-- (members can't set brought_snacks or attended: neither is in their column grant)

alter table public.season_settings
  add column if not exists attendance_bonus int not null default 100 check (attendance_bonus between 0 and 10000),
  add column if not exists snack_bonus      int not null default 50  check (snack_bonus between 0 and 10000);
grant update (attendance_bonus, snack_bonus) on public.season_settings to authenticated;  -- admin-only by policy

alter table public.ledger drop constraint if exists ledger_kind_check;
alter table public.ledger add constraint ledger_kind_check check (kind in
  ('start', 'prediction', 'champion', 'bailout', 'adjustment', 'survival', 'jackpot', 'transfer', 'attendance', 'snacks'));

-- Bring one person's bonus of one kind for one night to the right amount.
-- Rows use ref "<event id>:<n>", so every correction is a new unique row.
create or replace function public.sync_bonus(p_event uuid, p_user uuid, p_kind text, p_on boolean)
returns int language plpgsql security definer set search_path = '' as $$
declare s public.season_settings; target int; net int; n int; title text;
begin
  select * into s from public.season_settings where id = 1;
  perform 1 from public.profiles where id = p_user for update;
  select coalesce(sum(amount), 0), count(*) into net, n from public.ledger
   where user_id = p_user and kind = p_kind and ref like p_event::text || ':%';
  -- Once paid, a night's bonus keeps its amount even if the setting changes later.
  target := case when not p_on then 0
                 when net > 0 then net
                 else case p_kind when 'attendance' then s.attendance_bonus else s.snack_bonus end end;
  if target = net then return 0; end if;
  select e.title into title from public.events e where e.id = p_event;
  insert into public.ledger (user_id, amount, kind, ref, note)
  values (p_user, target - net, p_kind, p_event::text || ':' || (n + 1),
          case when p_kind = 'attendance' then 'Attendance bonus' else 'Snack bonus' end
          || coalesce(' · ' || title, '') || case when target < net then ' (corrected)' else '' end);
  if target > net then
    insert into public.activity (kind, user_id, body) values (p_kind, p_user,
      case p_kind when 'attendance'
        then format('%s showed up to %s and collected a %s BB attendance bonus.', public.display_name_of(p_user), coalesce(title, 'the watch party'), target - net)
        else format('%s brought snacks to %s. The Federal Snack Reserve awards %s BB.', public.display_name_of(p_user), coalesce(title, 'the watch party'), target - net) end);
  end if;
  return target - net;
end $$;

create or replace function public.set_attended(p_event uuid, p_user uuid, p_attended boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'admins only' using errcode = '42501'; end if;
  insert into public.attendance (event_id, user_id, rsvp, attended, updated_at)
  values (p_event, p_user, 'going', p_attended, now())
  on conflict (event_id, user_id) do update set attended = excluded.attended, updated_at = now();
  perform public.sync_bonus(p_event, p_user, 'attendance', p_attended);
end $$;

create or replace function public.set_brought_snacks(p_event uuid, p_user uuid, p_brought boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'admins only' using errcode = '42501'; end if;
  insert into public.attendance (event_id, user_id, rsvp, brought_snacks, updated_at)
  values (p_event, p_user, 'going', p_brought, now())
  on conflict (event_id, user_id) do update set brought_snacks = excluded.brought_snacks, updated_at = now();
  perform public.sync_bonus(p_event, p_user, 'snacks', p_brought);
end $$;

revoke execute on function public.sync_bonus(uuid, uuid, text, boolean) from public, anon, authenticated;
revoke execute on function public.set_brought_snacks(uuid, uuid, boolean) from public, anon;
grant execute on function public.set_brought_snacks(uuid, uuid, boolean) to authenticated;

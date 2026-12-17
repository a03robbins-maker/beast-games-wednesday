-- 008: "No eliminations this episode".
-- Approving results now requires every newly published episode to have either
-- staged eliminations or an explicit "nobody went home" flag. Additive and
-- safe to re-run.

create table if not exists public.episode_flags (
  episode         int primary key check (episode between 1 and 99),
  no_eliminations boolean not null default false,
  twist_posted_at timestamptz,
  updated_at      timestamptz not null default now()
);
alter table public.episode_flags enable row level security;
-- Admin-only: a "nobody went home" flag is itself a spoiler.
drop policy if exists "episode flags: admin" on public.episode_flags;
create policy "episode flags: admin" on public.episode_flags for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
grant select, insert, update, delete on public.episode_flags to authenticated;

create or replace function public.set_no_eliminations(p_episode int, p_on boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Admins only.' using errcode = '42501'; end if;
  if p_episode is null or p_episode < 1 or p_episode > 99 then raise exception 'Pick an episode.'; end if;
  if p_episode <= (select published_through from public.season_settings where id = 1) then
    raise exception 'Episode % is already published.', p_episode;
  end if;
  if p_on and exists (select 1 from public.contestant_results where eliminated_episode = p_episode) then
    raise exception 'Episode % has eliminations entered. Clear them first.', p_episode;
  end if;
  insert into public.episode_flags (episode, no_eliminations) values (p_episode, p_on)
  on conflict (episode) do update set no_eliminations = excluded.no_eliminations, updated_at = now();
end $$;

-- Keep the existing approval logic intact as approve_results_core; the public
-- approve_results becomes a checked wrapper around it.
do $$ begin
  if to_regprocedure('public.approve_results_core(integer, boolean)') is null then
    alter function public.approve_results(integer, boolean) rename to approve_results_core;
  end if;
end $$;
revoke execute on function public.approve_results_core(integer, boolean) from public, anon, authenticated;

create or replace function public.approve_results(p_through int, p_crown_winner boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare pub int; ep int; has boolean; flagged boolean; out jsonb;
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
  return out;
end $$;

revoke execute on function public.approve_results(integer, boolean) from public, anon;
grant execute on function public.approve_results(integer, boolean) to authenticated;
revoke execute on function public.set_no_eliminations(integer, boolean) from public, anon;
grant execute on function public.set_no_eliminations(integer, boolean) to authenticated;

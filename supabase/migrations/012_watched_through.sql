-- 012: "We've watched through Episode N" — one admin setting that every
--      spoiler rule keys off. Nothing past it can be entered, flagged or
--      approved (results), so nothing past it can reach members or the Journal.
-- Additive and safe to re-run.

alter table public.season_settings add column if not exists watched_through int not null default 0;
update public.season_settings set watched_through = greatest(watched_through, coalesce(published_through, 0)) where id = 1;
grant update (watched_through) on public.season_settings to authenticated;   -- admin-only by the settings update policy

create or replace function public.watched_through()
returns int language sql stable security definer set search_path = '' as $$
  select coalesce((select watched_through from public.season_settings where id = 1), 0);
$$;
revoke execute on function public.watched_through() from public, anon;
grant execute on function public.watched_through() to authenticated;

-- Can't go below what's already published, and can't publish past it.
create or replace function public.guard_watched_through()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.watched_through < 0 or new.watched_through > 99 then
    raise exception 'Pick an episode between 0 and 99.';
  end if;
  if coalesce(new.published_through, 0) > new.watched_through
     and new.published_through is distinct from old.published_through then
    raise exception 'You''ve only watched through Episode %. Change "We''ve watched through" at the top of the Control Room first.', new.watched_through;
  end if;
  if new.watched_through < coalesce(new.published_through, 0) then
    raise exception 'Results are already published through Episode %. You can''t set "watched through" lower than that.', new.published_through;
  end if;
  return new;
end $$;
drop trigger if exists season_watched_through on public.season_settings;
create trigger season_watched_through before update on public.season_settings
  for each row execute function public.guard_watched_through();

-- Eliminations and "no eliminations" flags only for episodes you've watched.
create or replace function public.guard_unwatched_episode()
returns trigger language plpgsql set search_path = '' as $$
declare ep int := (to_jsonb(new) ->> case tg_table_name when 'episode_flags' then 'episode' else 'eliminated_episode' end)::int;
        w int := public.watched_through();
begin
  if ep is not null and ep > w then
    raise exception 'You''ve only watched through Episode %. Change "We''ve watched through" at the top of the Control Room first.', w;
  end if;
  return new;
end $$;
drop trigger if exists results_watched on public.contestant_results;
create trigger results_watched before insert or update on public.contestant_results
  for each row execute function public.guard_unwatched_episode();
drop trigger if exists flags_watched on public.episode_flags;
create trigger flags_watched before insert or update on public.episode_flags
  for each row execute function public.guard_unwatched_episode();

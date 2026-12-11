-- ═════════════════════════════════════════════════════════════
-- 005 — Spoiler shield + betting reminders
-- Additive and safe to re-run. Run after 004_practice_members.sql.
--
--   • spoiler_reveals: a member taps "I've watched" for a settled round.
--     Until then, members who weren't at that round's party see a cover
--     instead of results (leaderboard, feed, journal, eliminations).
--   • betting_rounds.reminded_at: when the Commissioner last emailed the
--     "you haven't bet yet" reminder for a round.
-- ═════════════════════════════════════════════════════════════

create table if not exists public.spoiler_reveals (
  user_id    uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  round_id   uuid not null references public.betting_rounds (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, round_id)
);
alter table public.spoiler_reveals enable row level security;
drop policy if exists "reveals: read own" on public.spoiler_reveals;
create policy "reveals: read own" on public.spoiler_reveals
  for select to authenticated using (user_id = (select auth.uid()) or public.is_admin());
drop policy if exists "reveals: insert own" on public.spoiler_reveals;
create policy "reveals: insert own" on public.spoiler_reveals
  for insert to authenticated with check (user_id = (select auth.uid()));
revoke update, delete on public.spoiler_reveals from authenticated, anon;
revoke all on public.spoiler_reveals from anon;
grant select, insert on public.spoiler_reveals to authenticated;

alter table public.betting_rounds add column if not exists reminded_at timestamptz;
grant update (reminded_at) on public.betting_rounds to authenticated;   -- admin-only by the rounds update policy

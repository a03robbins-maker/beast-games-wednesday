-- 011: Notes the admin gives the Beast Street Journal writer for each round:
--      what happened on the show (spoiler-safe: written by the admin after
--      watching) and optional lore, printed as one section of the edition.
-- Admin-only. Additive and safe to re-run.

create table if not exists public.journal_notes (
  round_id    uuid primary key references public.betting_rounds (id) on delete cascade,
  show_notes  text not null default '' check (char_length(show_notes) <= 4000),
  lore        text not null default '' check (char_length(lore) <= 8000),
  updated_at  timestamptz not null default now()
);
alter table public.journal_notes enable row level security;
drop policy if exists "journal notes: admin" on public.journal_notes;
create policy "journal notes: admin" on public.journal_notes for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
revoke all on public.journal_notes from anon;
grant select, insert, update, delete on public.journal_notes to authenticated;

-- Hand-written editions become the round's lore, so nothing is lost when the
-- full edition is generated around them (the auto-recap marker and below are dropped).
insert into public.journal_notes (round_id, lore)
select j.round_id,
       left(rtrim(split_part(j.body, E'\n\n— — —\n📰 AUTO RECAP: ', 1)), 8000)
from public.journal_editions j
where j.source = 'manual' and j.round_id is not null
on conflict (round_id) do update set lore = excluded.lore
  where public.journal_notes.lore = '';

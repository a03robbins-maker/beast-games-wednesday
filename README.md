# Beast Games Wednesday

Watch-party app for **Beast Games Season 3**: watch nights every Wednesday,
**Dec 16, 2026 – Jan 13, 2027**. Built with Next.js 16 (App Router) and Supabase.

## Features

*Outrageous presentation, simple functionality.* All times are **US Central Time**.

- **The Arena** (`/`, signed out): giant countdown to the next party, approved
  member photos bouncing around, the official trailer (click to load), and an
  **Enter the Arena** button.
- **Member hub** (`/`, signed in): welcome, photo, Beast Bucks balance, rank,
  countdown, four big cards (Champion, Bets, Leaderboard, Next event) and a
  breaking-news ticker built from real events. Phones get a bottom tab bar.
- **Who wins it all?** (`/champion`): searchable contestant cards; pick and switch
  until the deadline (default Dec 23, 6 PM CT); everyone's picks revealed after
  it; ELIMINATED stamps; +1,000 BB for the correct champion.
- **Place your bets** (`/bets`): 3–5 admin questions a week, bet 50/100/250 BB,
  right = +bet, wrong = −bet. Editable until the deadline, locked server-side.
  Shows balance, money on the line, available, results and transaction history.
- **Leaderboard** (`/leaderboard`): podium, crown/clown, weekly rank changes,
  accuracy, automatic titles, champion picks once revealed, confetti.
- **Watch Party HQ** (`/event` → next party, `/events/[id]`): countdown, host,
  address and directions (members only), episodes, notes, RSVP (Absolutely /
  Maybe / Can't make it) with snacks, guest list, snack roster, add to calendar,
  schedule, volunteer to host, feedback.
- **How it works** (`/rules`) plus a `?` next to Beast Bucks balances.
- **Profile** (`/account`): name and photo (resized in the browser, approved by an
  admin before it appears on the public homepage).
- **Control Room** (`/admin`): watch parties (hosts, addresses, times), RSVPs and
  snacks, bet questions (create, edit, settle, void), contestants (photos,
  eliminations), season settings (champion deadline, trailer, declare champion),
  members (photo approval, admins), bank (corrections with an audit trail),
  announcements, episodes.
- **Welcome tour**: a three-screen walkthrough on a member's first visit to each
  device (jackpot pick, survival bets, bonuses). Replay it from `/rules`.
- **Home-screen app**: `app/manifest.ts` plus icons in `public/icons/`. On iPhone,
  Safari → Share → Add to Home Screen; on Android, Chrome menu → Add to Home screen.
- **Results tick-list** (`/admin/results`): search and tick who went out instead of
  typing lines; the typed form is still under "Type it instead".
- **Backup** (`/admin/backup`): download every table as one JSON file, or single
  tables as CSV. It reads with the admin's own session, so RLS still applies. The
  file contains members' email addresses: keep it private.
- **Going Home 💀 bets** (`/bets`): next to survival bets, pick who goes home in
  the round's episodes. It's a pool: winners get their stake back plus a share
  of the losing stakes, in proportion to what they put in. If nobody's right,
  everyone is refunded. Picks are sealed until the round locks.
- **Lock-time reveals**: when a round locks, the feed posts everyone's picks and
  calls out anyone who bet on both sides (the "hedgers"). The bet feed only shows
  "💸 Name just placed n bets" before that, never what they picked.
- **Real roster**: all 196 Season 3 players, with their names under each nation
  and their flags. Belarus and Russia compete as neutrals and show a white flag 🏳️.
- **Sealed Mega Jackpot picks**: nobody but you (and admins) can see your pick,
  or whether it's still alive, until the finale reveal.
- **Sound** is off by default (speaker icon in the header). Animations pause when
  the tab is hidden and respect "reduce motion".
- **Small, quick animations**: pages ease in, balances count up, countdown digits
  roll, a bet's button turns green with "✓ Locked in" once it's saved, and your
  leaderboard row glows with ▲/▼ when your place changed since your last visit
  (remembered on that device).

### The Beast Bucks economy

Everyone starts with 1,000 BB. Balances are an append-only `ledger` table that
members can read but never write. Every change goes through a SECURITY DEFINER
database function that takes row locks, and a unique `(user, kind, ref)` key means
nothing can pay out twice. Migration 003 adds:

- **Mega Jackpot**: one free, permanently locked pick of the season winner. The
  prize (100,000 → 40,000 → 20,000 → 10,000 → 5,000 BB) drops at each official
  episode release (`jackpot_tiers`, editable under Control Room → Season).
- **Betting rounds**: each round covers one or more episodes. Up to three survival
  bets per round (50–500 BB, steps of 50, even money), plus optional prop bets.
  A player's round limit is 50% of their balance when the round opens, capped at
  1,500 BB and rounded down to 50. Windows are enforced by timestamps, so there's
  no cron job.
- **Federal Reserve**: anyone under 100 BB when a round opens is topped up to 100,
  once per round.
- **BeastCredit** ratings (snapshotted at every results approval), **BeastPay**
  (1–2 BB per round), an activity feed, and end-of-season awards.
- **Spoiler-safe results**: eliminations are staged privately in
  `contestant_results` and only reach members through **APPROVE & PUBLISH RESULTS**.
- **Beast Street Journal**: an edition is drafted automatically after each
  approval and published by the commissioner.

The commissioner's week: schedule the party, open/close betting (Control Room →
Overview), approve results after watching, publish the Journal draft.

The commissioner's week now starts with one step: after watch night, bump
**"We've watched through Episode N"** at the top of the Control Room. Results,
eliminations and the Journal never go past that episode, and the database
refuses to stage or publish anything later. Then enter results, approve, and
publish the Journal.

### How admin access is enforced

1. `app/admin/layout.tsx` and every admin page call `requireAdmin()`.
2. Every admin server action calls `requireAdmin()` again, because server actions
   can be called directly and the layout check doesn't cover them.
3. Postgres row-level security and the database functions are the backstop.

## Project layout

```
app/
  page.tsx, _home/         Arena (signed out) / Member hub (signed in)
  champion/ bets/ leaderboard/ rules/ account/
  event/                   redirects to the next party
  events/[id]/             Watch Party HQ, RSVP actions, calendar.ics
  admin/                   Control Room pages + actions.ts
components/                Countdown, FloatingFaces, Trailer, Ticker, Toast, BB, …
lib/season.ts              pure game logic (ranking, titles, ticker, calendar)
lib/format.ts              Central Time + Beast Bucks formatting
lib/data.ts                shared Supabase reads
supabase/schema.sql        original tables (run first)
supabase/migrations/002_season.sql   expansion: economy, bets, champion, photos
supabase/migrations/003_economy.sql  Beast Bucks economy: jackpot, rounds, credit, journal
supabase/migrations/004_practice_members.sql  Practice rounds, removing/deleting members
supabase/migrations/005_spoilers_reminders.sql  Spoiler shield, betting reminders
supabase/migrations/006_practice_like_real.sql  Practice rounds with survival bets + pretend eliminations
supabase/migrations/007_bonuses.sql  Attendance and snack bonuses
supabase/migrations/008_no_eliminations.sql  "Nobody went home this episode"
supabase/migrations/009_schedule.sql  Christmas break, no-spoilers pledge, auto-opening rounds
supabase/migrations/010_going_home.sql  Going Home bets, sealed picks, reveals, player names
supabase/migrations/011_journal_notes.sql  Show notes and lore for the Journal writer
supabase/migrations/012_watched_through.sql  "We've watched through Episode N" gate
supabase/migrations/013_roster.sql  The real Season 3 cast list
lib/journal.ts             Journal writer (Claude, with a template fallback)
lib/tracker.ts, lib/tracker-parse.ts  Elimination tracker check (spoiler-safe)
supabase/tests/            database tests (local Postgres 16): run.sh .
```

Tests: `npm test` (logic) and `supabase/tests/run.sh .` (database rules, needs a
local Postgres listening on the socket configured at the top of `run.sh`).
`supabase/tests/run008.sh .` also runs migrations 008–013 twice each and their tests.

---

## Setup

### 1. Create the Supabase project and run the schema

1. Go to <https://supabase.com/dashboard>, then **New project**. Pick any name
   and save the database password somewhere safe.
2. When it's ready, open **SQL Editor → New query**, paste the whole of
   [`supabase/schema.sql`](supabase/schema.sql), and click **Run**. You should
   see "Success. No rows returned". The file is safe to run again later.
   - It seeds five watch nights at **7:00 PM US Eastern**. If you want a
     different time zone, edit the `America/New_York` lines at the bottom
     before running, or change the times later in **Admin → Watch nights**.
3. **Project Settings → API** (or **Connect**): copy the **Project URL** and
   the **anon public** key. You'll need them below.
4. **Authentication → URL Configuration**:
   - **Site URL**: `https://beastgames.robbinz.space`
   - **Redirect URLs**: add all three:
     - `http://localhost:3000/**`
     - `https://beastgames.robbinz.space/**`
     - `https://*-<your-vercel-team>.vercel.app/**` (optional, for preview deploys)

   Magic links only redirect to URLs on this list.

5. **Email sending (required before inviting anyone).** Supabase's built-in
   sender only emails your own team and only a few per hour. Use Resend:
   - In Resend, add the domain and add its DNS records in Namecheap. They all go
     on new hosts (`resend._domainkey`, `send`, `rsend`, `_dmarc`), so root MX
     and TXT email forwarding is untouched. Keep **Enable receiving** off.
   - Create a **Sending access** API key and paste it only into Supabase
     **Authentication → Emails → SMTP Settings**: host `smtp.resend.com`,
     port `465`, username `resend`, sender `watchparty@robbinz.space`.
6. **Email templates (so links work on any device).** In
   **Authentication → Emails → Templates**, set the body of both
   **Magic Link** and **Confirm signup** to:
   ```html
   <h2>Sign in to Beast Games Wednesday</h2>
   <p><a href="https://beastgames.robbinz.space/auth/callback?token_hash={{ .TokenHash }}&type=email">Click here to sign in</a></p>
   <p>If you didn't ask for this, you can ignore this email.</p>
   ```
   The default `{{ .ConfirmationURL }}` link only works in the same browser
   that requested it, so it fails when people tap it on their phones.

### 1b. Run the expansion migration

In the Supabase **SQL Editor**, paste all of `supabase/migrations/002_season.sql`
and click **Run**. It only adds things (no data is deleted) and is safe to run
again. It also creates the public `photos` storage bucket and gives every existing
member their 1,000 BB starting fortune.

### 1c. Run the Beast Bucks economy migration

Paste all of `supabase/migrations/003_economy.sql` into the SQL Editor and click
**Run** (after 002). It's additive and safe to re-run. Existing champion picks
become locked Mega Jackpot tickets. Then, in the Control Room:

1. **Season & jackpot**: check the five jackpot deadlines match the official
   episode release times (the defaults assume 2 AM Central on Dec 16, 23, 30,
   Jan 6 and Jan 13).
2. **Contestants**: paste the contestant list (`number, name, country, CC` per line).
3. **Betting rounds**: create Round 1 with its episodes and open it.

### 1c-2. Practice rounds, member removal, sign-in codes

Paste all of `supabase/migrations/004_practice_members.sql` into the SQL Editor
and click **Run** (after 003). Additive and safe to re-run.

- **Practice rounds**: when creating a round, tick *Practice round*. It plays
  exactly like a real round (survival bets, props, limits). Finish it on the
  Betting rounds page: tick who's "out" in the practice and answer the props.
  Play money: balances and real contestants never change. Needs migration 006.
- **Members → Remove** hides a member and blocks betting and sign-in
  (reversible). Removed members can then be **Deleted forever**.
- **Sign-in codes**: in Supabase → Authentication → Emails → *Magic Link*,
  add `{{ .Token }}` to the template so the email carries a 6-digit code as
  well as the link. Members type the code on the site, which keeps them
  signed in in the browser they actually use.

### 1c-3. Spoiler shield and betting reminders

Paste all of `supabase/migrations/005_spoilers_reminders.sql` into the SQL
Editor and click **Run** (after 004).

- **Spoiler shield**: after results are approved, members who weren't marked
  attended (or RSVP'd going) for that round's party see a cover instead of
  results until they tap "I've watched". Rules, watch parties and the Control
  Room stay reachable. Admins never see it.
- **Reminder emails**: the Betting rounds page has a "Remind N who haven't
  bet" button. It sends through Resend's API, so add two Vercel environment
  variables: `RESEND_API_KEY` (a Resend API key with sending access) and
  `EMAIL_FROM` (e.g. `Beast Games <noreply@your-domain>`, on a domain verified
  in Resend: the same sender Supabase's SMTP uses). Then redeploy.

### 1c-4. Attendance and snack bonuses

Run `supabase/migrations/007_bonuses.sql` (after 006). On Control Room →
RSVPs & snacks, "Mark attended" pays 100 BB and "Brought snacks" pays 50 BB
(change on Season & jackpot); unticking takes it back. The leaderboard shows
🍿/🥨 counts, and the season awards add Perfect Attendance and The Snack Tycoon.

### 1c-5. Going Home bets, schedule rules, the watched-episode gate, the real roster

Run these in order in the SQL Editor (after 007). Each one is additive and safe
to re-run, and none of them changes settled rounds, existing bets, jackpot
tickets or ledger history.

- **008, no eliminations**: on Control Room → Results, an episode can be marked
  "Nobody went home". Approving results needs every new episode to have either
  eliminations or that flag, so an episode can't be skipped by accident.
- **009, schedule**: a **break window** (Christmas) with no bets, snapshots or
  bailouts; a "No spoilers: I haven't watched ahead" pledge on every bet; the
  next round opens on its own when the previous one settles; Mega Jackpot
  deadlines must run in tier order and every change is logged.
- **010, Going Home**: Going Home bets, sealed picks, lock-time reveals,
  player names, exit reasons and the sealed Mega Jackpot (revealed in the round
  marked **🏆 Finale round** on Control Room → Betting rounds). Exit reasons:
  *quit* counts as eliminated, while *medical* or *production removal* voids
  Going Home bets on that player. BeastPay roasts you (with a toast) when a
  transfer drops your BeastCredit tier.
- **011, Journal notes**: Control Room → Journal → "📝 Notes for the writer"
  has two boxes per round. **Show notes**: what happened on the show, so the
  Journal can cover it. **Lore**: your own inside jokes. The Journal prints
  the lore as its own "🕵️ Lore Desk" section and roasts the rest.
- **012, watched through**: the "We've watched through Episode N" setting.
  You can't publish past it or set it below what's already published.
- **013, roster**: the real Season 3 cast list. Eleven nations that weren't on
  the show become the eleven that were (American Samoa, Aruba, Bermuda, British
  Virgin Islands, Cayman Islands, Cook Islands, Guam, Hong Kong, Kosovo, Puerto
  Rico, US Virgin Islands), keeping their numbers. Only nations nobody had bet
  on were changed. Every player's name is filled in.

**Tracker check** (Control Room → Results → "Check the tracker through Episode N"): reads the
Open Thread News elimination tracker only when you tap it, ignores everything
after your watched episode, and stages exits as drafts for you to check.
Disagreements are listed as conflicts. It never approves or settles anything.
Episodes you've published as "nobody went home" are treated as final. Control
Room → Contestants also has "Fill names from the tracker", which never
overwrites names you've entered.

### 1d. (Optional) AI-written Beast Street Journal

Without a key the Journal uses built-in templates, and the game works the same.
For AI commentary, create an API key at console.anthropic.com (Settings → API
keys), add billing credit, and add it in Vercel → Project → Settings →
Environment Variables as `ANTHROPIC_API_KEY`, then redeploy. The key stays on the
server. Each edition is one request (roughly $0.04; well under $1 a season).
Set `JOURNAL_MODEL` to override the default model (for example
`claude-haiku-5-5`, around 40× cheaper). If the AI fails, the template edition is
used instead.

Each edition roasts the group's bets (market recap, biggest bets, Hall of
Shame, movers, jackpot casualties, power rankings, and more), covers the show
only through the round's episodes, and never names a sealed jackpot pick.
**Regenerate** rewrites a draft. Published editions are never changed.

### 2. Run it locally

```bash
cp .env.example .env.local   # then fill in the Supabase URL and anon key
npm install
npm run dev
```

Open <http://localhost:3000>, click **Sign in**, and use the link from your
email. Open the link in the same browser you requested it from.

### 3. Make yourself admin

After you've signed in once, so your profile exists, run this in the Supabase
**SQL Editor**:

```sql
update public.profiles set is_admin = true where email = 'you@example.com';
```

Reload the site and an **Admin** link appears in the header. From then on you
can promote other members from **Admin → Members**. The app has no
"make me admin" button, so nobody can promote themselves.

### 4. Push to GitHub

Create an **empty** repository on GitHub (no README or .gitignore), then:

```bash
git remote add origin https://github.com/<you>/beast-games-wednesday.git
git push -u origin main
```

`.env.local` is in `.gitignore`, so your keys stay out of the repo.

### 5. Deploy to Vercel

1. <https://vercel.com/new> → **Import** the GitHub repo. The framework is
   detected as Next.js; keep the defaults.
2. Under **Environment Variables**, add:

   | Name | Value |
   | --- | --- |
   | `NEXT_PUBLIC_SUPABASE_URL` | your Project URL |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | your anon public key |
   | `NEXT_PUBLIC_SITE_URL` | `https://beastgames.robbinz.space` |
   | `NEXT_PUBLIC_TIMEZONE` | `America/New_York` (or your zone) |

   Choose type **Config**, not Secret: Vercel won't save `NEXT_PUBLIC_*`
   variables as Secrets. Paste the values themselves, not the names Supabase
   shows next to them.

3. **Deploy.** Every later push to `main` redeploys automatically.

If you change an env var later, redeploy (**Deployments → ⋯ → Redeploy**).
`NEXT_PUBLIC_*` values are baked in at build time.

### 6. Connect `beastgames.robbinz.space` (Namecheap DNS)

You're adding **one CNAME record for the `beastgames` subdomain only**. Your
email forwarding lives in the MX and TXT records on the root domain (`@`), and
this change doesn't touch them.

1. **Vercel:** Project → **Settings → Domains → Add** →
   `beastgames.robbinz.space`. Vercel shows the CNAME target to use. It's either
   `cname.vercel-dns.com` or a project-specific value like
   `xxxxxxxx.vercel-dns-0xx.com`. Copy the exact value Vercel shows.
2. **Namecheap:** **Domain List → robbinz.space → Manage → Advanced DNS**.
   Under **Host Records**, click **Add New Record**:

   | Type | Host | Value | TTL |
   | --- | --- | --- | --- |
   | CNAME Record | `beastgames` | *(the target from Vercel)* | Automatic |

   Click the green ✓ to save. Then:
   - **Don't** edit or delete any existing records, especially the **MX** and
     **TXT** records under **Mail Settings** (email forwarding).
   - **Don't** switch nameservers to Vercel. That would move all DNS, including
     your email records, away from Namecheap.
   - Host is just `beastgames`, not the full domain. Namecheap adds
     `.robbinz.space` for you.
   - If a `beastgames` record already exists (for example a URL redirect or an
     A record), delete only that one. A host can't have a CNAME alongside other
     records.
3. Back in Vercel's Domains page, wait for **Valid Configuration**. This usually
   takes a few minutes and can take up to an hour or so. Vercel issues the
   HTTPS certificate automatically.
4. To check it from a terminal:
   ```bash
   dig +short beastgames.robbinz.space CNAME
   ```
   It should print the Vercel target.
5. Confirm Supabase **Site URL** and **Redirect URLs** use
   `https://beastgames.robbinz.space` (step 1.4). Then sign in on the live site
   to test the full magic-link flow.

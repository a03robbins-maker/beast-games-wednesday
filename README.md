# Beast Games Wednesday

Watch-party app for **Beast Games Season 3**: watch nights every Wednesday,
**Dec 16, 2026 – Jan 13, 2027**. Built with Next.js 16 (App Router) and Supabase.

## Features

- **Magic-link sign-in.** Members enter their email and click the link; no passwords.
- **Profiles.** A profile is created automatically on first sign-in (database
  trigger, with a fallback in the sign-in callback). New members land on
  `/account` to pick a display name.
- **Watch nights.** Each night has a page with its episodes, RSVPs (Going / Maybe /
  Can't make it) and a feedback form.
- **Feedback API** (`POST /api/feedback`). The sender is taken from the signed-in
  session cookie. Any `userId` in the request body is ignored, and signed-out
  requests get `401`.
- **Admin area** (`/admin`), for admins only:
  - Overview: member, watch-night and episode counts, plus recent feedback
  - **Watch nights**: add, edit and delete
  - **Episodes**: add, edit, delete, and assign to a watch night
  - **Members**: everyone's RSVP and attendance counts; make or remove admins
  - **Attendance**: per-night RSVP list with a "mark attended" toggle

### How admin access is enforced

Admin access is checked in three places:

1. `app/admin/layout.tsx` and every admin page call `requireAdmin()`.
2. Every admin server action calls `requireAdmin()` again, because server actions
   can be called directly and the layout check doesn't cover them.
3. Postgres row-level security (`supabase/schema.sql`) is the backstop. Members
   can write only their own display name, RSVP and feedback. Only admins can
   write watch nights and episodes. `is_admin` and `attended` can be changed
   only through `set_admin()` / `set_attended()`, which check that the caller is
   an admin, or by you in the Supabase SQL Editor.

## Project layout

```
app/
  page.tsx                 home: list of watch nights
  events/[id]/             watch-night page, RSVP action
  login/                   magic-link form
  auth/callback/route.ts   magic-link landing (creates session + profile)
  auth/signout/route.ts
  account/                 display name
  api/feedback/route.ts    feedback API (session-based)
  admin/                   admin layout, actions, events/episodes/members/attendance
components/FeedbackForm.tsx
lib/auth.ts                getCurrentUser / requireUser / requireAdmin
lib/supabase/              server client + session refresh
proxy.ts                   refreshes the Supabase session on each request
supabase/schema.sql        tables, trigger, RLS policies, seed watch nights
```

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

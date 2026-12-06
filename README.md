# Grid — First Pilot PWA

Invite-only close-friend chronological photo feed and private habit commitment tracker.

## Local Setup

1. Run `supabase/schema.sql` inside your Supabase project's **SQL Editor** and mint your founder root invite:
   ```sql
   INSERT INTO public.invites (code, inviter_id, circle_id, status, expires_at)
   VALUES ('GRID-FOUNDER-001', NULL, 'circle_1', 'reserved', now() + interval '30 days');
   ```
2. Copy `.env.example` to `.env.local` and fill in your Supabase keys plus `FOUNDER_EMAIL`.
3. Run locally:
   ```bash
   npm install
   npm run dev
   ```

## Deploying to Vercel

1. Push this repo to GitHub (never commit `.env.local` — it is ignored by `.gitignore`).
2. Import the GitHub repository in [Vercel](https://vercel.com/new).
3. Add these Environment Variables in **Vercel → Project Settings → Environment Variables**:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `NEXT_PUBLIC_APP_URL` (your live `https://...vercel.app` or custom domain)
   - `FOUNDER_EMAIL` (your account email for `/admin/metrics`)
4. Deploy! Pilot members and investors can open your invite link on iPhone/Android and tap **Add to Home Screen** for the full-screen native-style PWA experience.

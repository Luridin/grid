-- 009_waitlist_requests.sql
-- Waitlist signups from the GRID marketing website, managed by founders in /admin/metrics.

CREATE TABLE IF NOT EXISTS public.waitlist_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL,
  heard_about text NOT NULL,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'invited', 'archived')),
  invite_id uuid REFERENCES public.invites(id) ON DELETE SET NULL,
  invite_code text,
  invited_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_waitlist_requests_email_lower
  ON public.waitlist_requests (lower(email));

CREATE INDEX IF NOT EXISTS idx_waitlist_requests_status_created
  ON public.waitlist_requests (status, created_at DESC);

-- Lock down with RLS: no anon/authenticated access; only server-side service_role reads/writes.
ALTER TABLE public.waitlist_requests ENABLE ROW LEVEL SECURITY;

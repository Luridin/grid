-- =============================================================================
-- Migration 008: Seen Feed Posts Tracking
-- Optional fast-path table for per-post seen tracking (also works immediately
-- out-of-the-box via compact auth user_metadata watermark + prefix fallback
-- before this migration is run).
-- Run once in Supabase Dashboard -> SQL Editor -> New Query -> Run
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.post_views (
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  post_id uuid NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  seen_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, post_id)
);

CREATE INDEX IF NOT EXISTS idx_post_views_user_seen
  ON public.post_views (user_id, seen_at DESC);

ALTER TABLE public.post_views ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can read own post views" ON public.post_views;
CREATE POLICY "Users can read own post views"
  ON public.post_views FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can record own post views" ON public.post_views;
CREATE POLICY "Users can record own post views"
  ON public.post_views FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own post views" ON public.post_views;
CREATE POLICY "Users can update own post views"
  ON public.post_views FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

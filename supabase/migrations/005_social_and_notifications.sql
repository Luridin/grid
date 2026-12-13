-- =============================================================================
-- Migration 005: Grouped Reactions, Friend Introductions, Notifications & Web Push
-- Run once in Supabase Dashboard -> SQL Editor -> New Query -> Run
-- =============================================================================
ar
-- 1. Dual-acceptance tracking for Friend Introductions on `connections`
ALTER TABLE public.connections
  ADD COLUMN IF NOT EXISTS accepted_by_a boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS accepted_by_b boolean NOT NULL DEFAULT false;

-- Backfill existing accepted connections
UPDATE public.connections
SET accepted_by_a = true, accepted_by_b = true
WHERE status = 'accepted';

-- 2. Grouped Emoji Reactions (keeps comments clean for written notes)
CREATE TABLE IF NOT EXISTS public.post_reactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id uuid NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  emoji text NOT NULL CHECK (emoji IN ('🔥', '💪', '👏', '⚡')),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT post_reactions_unique UNIQUE (post_id, user_id, emoji)
);

CREATE INDEX IF NOT EXISTS idx_post_reactions_post
  ON public.post_reactions (post_id);

-- 3. In-App Activity & Nudges Inbox
CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  actor_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  kind text NOT NULL
    CHECK (kind IN ('reaction', 'reply', 'nudge', 'intro_request', 'intro_accepted')),
  post_id uuid REFERENCES public.posts(id) ON DELETE CASCADE,
  connection_id uuid REFERENCES public.connections(id) ON DELETE CASCADE,
  preview text NOT NULL,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_notifications_recipient_time
  ON public.notifications (recipient_id, created_at DESC);

-- 4. Web Push Subscriptions (PWA lock-screen notifications)
CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  endpoint text NOT NULL UNIQUE,
  p256dh text NOT NULL,
  auth text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_push_subscriptions_user
  ON public.push_subscriptions (user_id);

-- 5. Row-Level Security Policies
ALTER TABLE public.post_reactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "post_reactions_select_visible" ON public.post_reactions;
CREATE POLICY "post_reactions_select_visible" ON public.post_reactions
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.posts p
      WHERE p.id = post_id
        AND p.deleted_at IS NULL
        AND (p.author_id = auth.uid() OR public.are_connected(p.author_id, auth.uid()))
    )
  );

DROP POLICY IF EXISTS "post_reactions_insert_visible" ON public.post_reactions;
CREATE POLICY "post_reactions_insert_visible" ON public.post_reactions
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.posts p
      WHERE p.id = post_id
        AND p.deleted_at IS NULL
        AND (p.author_id = auth.uid() OR public.are_connected(p.author_id, auth.uid()))
    )
  );

DROP POLICY IF EXISTS "post_reactions_delete_own" ON public.post_reactions;
CREATE POLICY "post_reactions_delete_own" ON public.post_reactions
  FOR DELETE TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "notifications_select_recipient" ON public.notifications;
CREATE POLICY "notifications_select_recipient" ON public.notifications
  FOR SELECT TO authenticated
  USING (recipient_id = auth.uid());

DROP POLICY IF EXISTS "notifications_update_recipient" ON public.notifications;
CREATE POLICY "notifications_update_recipient" ON public.notifications
  FOR UPDATE TO authenticated
  USING (recipient_id = auth.uid())
  WITH CHECK (recipient_id = auth.uid());

DROP POLICY IF EXISTS "push_subscriptions_owner_all" ON public.push_subscriptions;
CREATE POLICY "push_subscriptions_owner_all" ON public.push_subscriptions
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- 6. Enable Supabase Realtime on `notifications` so the Activity bell updates live
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'notifications'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
  END IF;
END $$;

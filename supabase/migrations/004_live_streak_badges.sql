-- =============================================================================
-- Migration 004: Live Streak Badges, Connection-Scoped RLS & Supabase Realtime
-- Run once in Supabase Dashboard -> SQL Editor -> New Query -> Run
-- =============================================================================

-- 1. Add today_status to user_streaks (Single Source of Truth for badge color/state)
ALTER TABLE public.user_streaks
  ADD COLUMN IF NOT EXISTS today_status text NOT NULL DEFAULT 'PENDING';

ALTER TABLE public.user_streaks
  DROP CONSTRAINT IF EXISTS user_streaks_today_status_check;

ALTER TABLE public.user_streaks
  ADD CONSTRAINT user_streaks_today_status_check
  CHECK (today_status IN ('PENDING', 'COMPLETED', 'REST_DAY', 'RECOVERY_WINDOW'));

-- Backfill today_status from existing streak_state
UPDATE public.user_streaks
SET today_status = CASE
  WHEN streak_state = 'FROZEN_AT_RISK' THEN 'RECOVERY_WINDOW'
  ELSE today_status
END;

-- 2. Replace user_streaks RLS policies:
--    - Owner can read/write their own row
--    - Approved, non-blocked connections can SELECT (and receive Realtime updates)
--      ONLY while the target member's account is not expired.
--    - Blocking or removing a connection immediately revokes read & realtime access.
DROP POLICY IF EXISTS "user_streaks_owner_all" ON public.user_streaks;
DROP POLICY IF EXISTS "user_streaks_select_self_or_friends" ON public.user_streaks;
DROP POLICY IF EXISTS "user_streaks_write_owner" ON public.user_streaks;
DROP POLICY IF EXISTS "user_streaks_update_owner" ON public.user_streaks;
DROP POLICY IF EXISTS "user_streaks_delete_owner" ON public.user_streaks;

CREATE POLICY "user_streaks_select_self_or_friends" ON public.user_streaks
  FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR (
      public.are_connected(user_id, auth.uid())
      AND EXISTS (
        SELECT 1
        FROM public.profiles p
        WHERE p.id = user_streaks.user_id
          AND p.subscription_status <> 'expired'
      )
    )
  );

CREATE POLICY "user_streaks_write_owner" ON public.user_streaks
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "user_streaks_update_owner" ON public.user_streaks
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "user_streaks_delete_owner" ON public.user_streaks
  FOR DELETE TO authenticated
  USING (user_id = auth.uid());

-- 3. Enable Supabase Realtime broadcast on user_streaks (idempotent)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'user_streaks'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.user_streaks;
  END IF;
END $$;

-- =============================================================================
-- Migration 003: Grid Activity Counter, T+1 Lock, XP & Streak Recovery Engine
-- Run once in Supabase Dashboard -> SQL Editor -> New Query -> Run
-- =============================================================================

-- 1. Extend commitments with tier (CORE / BONUS), effective_from_date, and T+1 pending_changes
ALTER TABLE public.commitments
  ADD COLUMN IF NOT EXISTS tier text NOT NULL DEFAULT 'CORE',
  ADD COLUMN IF NOT EXISTS effective_from_date date,
  ADD COLUMN IF NOT EXISTS pending_changes jsonb;

ALTER TABLE public.commitments
  DROP CONSTRAINT IF EXISTS commitments_tier_check;

ALTER TABLE public.commitments
  ADD CONSTRAINT commitments_tier_check
  CHECK (tier IN ('CORE', 'BONUS'));

-- 2. Daily Summaries (Authoritative per-local-day state machine & T+1 snapshot)
CREATE TABLE IF NOT EXISTS public.daily_summaries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  local_date date NOT NULL,
  required_core_count integer NOT NULL DEFAULT 0,
  completed_core_count integer NOT NULL DEFAULT 0,
  completed_bonus_count integer NOT NULL DEFAULT 0,
  -- Snapshot of CORE commitment IDs and targets locked at start of local_date (T+1 Lock)
  locked_core_ids uuid[] NOT NULL DEFAULT ARRAY[]::uuid[],
  locked_targets jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'COMPLETED', 'REST_DAY', 'MISSED', 'RECOVERED')),
  xp_earned integer NOT NULL DEFAULT 0,
  streak_count_snapshot integer NOT NULL DEFAULT 0,
  completed_at_utc timestamptz,
  recovered_at_utc timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT daily_summaries_unique_user_date UNIQUE (user_id, local_date)
);

CREATE INDEX IF NOT EXISTS idx_daily_summaries_user_date
  ON public.daily_summaries (user_id, local_date DESC);

-- 3. User Streaks & Recovery / Reschedule State
CREATE TABLE IF NOT EXISTS public.user_streaks (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  current_streak integer NOT NULL DEFAULT 0,
  longest_streak integer NOT NULL DEFAULT 0,
  total_xp integer NOT NULL DEFAULT 0,
  last_completed_date date,
  streak_state text NOT NULL DEFAULT 'ACTIVE'
    CHECK (streak_state IN ('ACTIVE', 'FROZEN_AT_RISK', 'RESET')),
  at_risk_date date,
  recovery_window_expires_at_utc timestamptz,
  last_reschedule_week text,
  last_forgot_override_month text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 4. Row-Level Security (Private by default: owner only)
ALTER TABLE public.daily_summaries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_streaks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "daily_summaries_owner_all" ON public.daily_summaries;
CREATE POLICY "daily_summaries_owner_all" ON public.daily_summaries
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "user_streaks_owner_all" ON public.user_streaks;
CREATE POLICY "user_streaks_owner_all" ON public.user_streaks
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

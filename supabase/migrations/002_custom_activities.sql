-- =============================================================================
-- Migration 002: Expand Commitments for Preset + Custom Activities & Tracking Methods
-- Run once in Supabase Dashboard -> SQL Editor -> New Query -> Run
-- =============================================================================

-- 1. Drop legacy activity_type CHECK constraint & single-type uniqueness
ALTER TABLE public.commitments
  DROP CONSTRAINT IF EXISTS commitments_activity_type_check;

ALTER TABLE public.commitments
  DROP CONSTRAINT IF EXISTS commitments_unique_user_activity;

-- 2. Add title, tracking_method, and step_increment columns
ALTER TABLE public.commitments
  ADD COLUMN IF NOT EXISTS title text,
  ADD COLUMN IF NOT EXISTS tracking_method text NOT NULL DEFAULT 'checkbox',
  ADD COLUMN IF NOT EXISTS step_increment numeric NOT NULL DEFAULT 1;

-- 3. Add updated CHECK constraints on commitments
ALTER TABLE public.commitments
  DROP CONSTRAINT IF EXISTS commitments_tracking_method_check;

ALTER TABLE public.commitments
  ADD CONSTRAINT commitments_tracking_method_check
  CHECK (tracking_method IN ('checkbox', 'duration', 'quantity', 'counter'));

ALTER TABLE public.commitments
  DROP CONSTRAINT IF EXISTS commitments_activity_type_valid;

ALTER TABLE public.commitments
  ADD CONSTRAINT commitments_activity_type_valid
  CHECK (
    activity_type IN (
      'resistance_training',
      'sunlight',
      'water',
      'step_counter',
      'meditation',
      'custom'
    )
  );

-- 4. Allow 'in_progress' status on activity_logs for incremental trackers (water, steps)
ALTER TABLE public.activity_logs
  DROP CONSTRAINT IF EXISTS activity_logs_status_check;

ALTER TABLE public.activity_logs
  ADD CONSTRAINT activity_logs_status_check
  CHECK (status IN ('in_progress', 'completed', 'rescheduled', 'missed', 'recovered'));

-- 5. Backfill existing rows with human-readable titles & defaults
UPDATE public.commitments
SET
  title = CASE activity_type
    WHEN 'resistance_training' THEN 'Resistance Training'
    WHEN 'sunlight' THEN 'Sunlight Exposure'
    WHEN 'water' THEN 'Water Intake'
    WHEN 'step_counter' THEN 'Step Counter'
    WHEN 'meditation' THEN 'Meditation'
    ELSE COALESCE(title, 'Custom Activity')
  END,
  tracking_method = CASE activity_type
    WHEN 'resistance_training' THEN 'duration'
    WHEN 'sunlight' THEN 'duration'
    WHEN 'meditation' THEN 'duration'
    WHEN 'water' THEN 'quantity'
    WHEN 'step_counter' THEN 'counter'
    ELSE tracking_method
  END,
  daily_target = COALESCE(
    daily_target,
    CASE activity_type
      WHEN 'resistance_training' THEN 45
      WHEN 'sunlight' THEN 15
      WHEN 'meditation' THEN 10
      WHEN 'water' THEN 2500
      WHEN 'step_counter' THEN 8000
      ELSE 1
    END
  ),
  target_unit = COALESCE(
    target_unit,
    CASE activity_type
      WHEN 'resistance_training' THEN 'min'
      WHEN 'sunlight' THEN 'min'
      WHEN 'meditation' THEN 'min'
      WHEN 'water' THEN 'ml'
      WHEN 'step_counter' THEN 'steps'
      ELSE 'times'
    END
  ),
  step_increment = CASE activity_type
    WHEN 'water' THEN 250
    WHEN 'step_counter' THEN 500
    WHEN 'resistance_training' THEN 15
    WHEN 'sunlight' THEN 5
    WHEN 'meditation' THEN 5
    ELSE 1
  END
WHERE title IS NULL;

ALTER TABLE public.commitments
  ALTER COLUMN title SET NOT NULL;

-- 6. Allow multiple custom activities per user, prevent duplicate active presets
CREATE UNIQUE INDEX IF NOT EXISTS idx_commitments_unique_active_preset
  ON public.commitments (user_id, activity_type)
  WHERE active = true AND activity_type <> 'custom';

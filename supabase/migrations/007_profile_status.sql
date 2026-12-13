-- =============================================================================
-- Migration 007: Profile Custom Status (max 200 chars)
-- Optional fast-path column on profiles (also works immediately via auth user_metadata
-- fallback before this migration is run).
-- Run once in Supabase Dashboard -> SQL Editor -> New Query -> Run
-- =============================================================================

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS status_text text
    CHECK (status_text IS NULL OR char_length(status_text) <= 200);

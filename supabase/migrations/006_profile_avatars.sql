-- =============================================================================
-- Migration 006: Profile Avatars
-- Optional fast-path column on profiles (avatars also work immediately via
-- Supabase Storage `post-media/avatars/<user_id>.jpg` even before running this).
-- Run once in Supabase Dashboard -> SQL Editor -> New Query -> Run
-- =============================================================================

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS avatar_url text;

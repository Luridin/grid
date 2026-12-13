-- =============================================================================
-- Grid — First Pilot Database Schema (PostgreSQL / Supabase)
-- Paste into Supabase Dashboard -> SQL Editor -> New Query -> Run
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. PROFILES (1:1 with auth.users)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name text NOT NULL,
  handle text NOT NULL UNIQUE,
  avatar_url text,
  status_text text CHECK (status_text IS NULL OR char_length(status_text) <= 200),
  timezone text NOT NULL DEFAULT 'Asia/Kolkata',
  circle_id text NOT NULL DEFAULT 'circle_1',

  -- Membership & 1-month trial state
  trial_started_at timestamptz NOT NULL DEFAULT now(),
  trial_ends_at timestamptz NOT NULL DEFAULT (now() + interval '1 month'),
  subscription_status text NOT NULL DEFAULT 'trial'
    CHECK (subscription_status IN ('trial', 'active', 'past_due', 'canceled', 'expired')),
  plan_tier text NOT NULL DEFAULT 'none'
    CHECK (plan_tier IN ('none', 'monthly', 'annual')),
  current_period_end timestamptz,

  -- 50 free non-replenishing invitations per account
  free_invites_remaining integer NOT NULL DEFAULT 50
    CHECK (free_invites_remaining >= 0),

  -- Notification & quiet-hour controls
  notifications_enabled boolean NOT NULL DEFAULT true,
  quiet_hours_start time NOT NULL DEFAULT '22:00',
  quiet_hours_end time NOT NULL DEFAULT '07:00',

  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- -----------------------------------------------------------------------------
-- 2. INVITES (Single-use, reserved on send, consumed atomically on redemption)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  inviter_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  circle_id text NOT NULL DEFAULT 'circle_1',
  status text NOT NULL DEFAULT 'reserved'
    CHECK (status IN ('reserved', 'redeemed', 'revoked', 'expired')),
  redeemed_by uuid UNIQUE REFERENCES public.profiles(id) ON DELETE SET NULL,
  expires_at timestamptz DEFAULT (now() + interval '14 days'),
  created_at timestamptz NOT NULL DEFAULT now(),
  redeemed_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_invites_inviter_status
  ON public.invites (inviter_id, status);

-- -----------------------------------------------------------------------------
-- 3. CONNECTIONS (Canonical pair ordering + explicit block enforcement)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.connections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_a uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  user_b uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  requested_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  introduced_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  blocked_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'accepted', 'blocked')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT connections_canonical_order CHECK (user_a < user_b),
  CONSTRAINT connections_unique_pair UNIQUE (user_a, user_b)
);

CREATE INDEX IF NOT EXISTS idx_connections_user_a ON public.connections (user_a, status);
CREATE INDEX IF NOT EXISTS idx_connections_user_b ON public.connections (user_b, status);

-- Helper: true iff two users have an active, non-blocked friendship
CREATE OR REPLACE FUNCTION public.are_connected(uid1 uuid, uid2 uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.connections c
    WHERE c.user_a = LEAST(uid1, uid2)
      AND c.user_b = GREATEST(uid1, uid2)
      AND c.status = 'accepted'
  );
$$;

-- -----------------------------------------------------------------------------
-- 4. HABIT COMMITMENTS & IDEMPOTENT ACTIVITY LOGS (Private by default)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.commitments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  activity_type text NOT NULL
    CHECK (activity_type IN ('resistance_training', 'sunlight', 'water', 'step_counter', 'meditation', 'custom')),
  title text NOT NULL DEFAULT 'Strength Training',
  tracking_method text NOT NULL DEFAULT 'checkbox'
    CHECK (tracking_method IN ('checkbox', 'duration', 'quantity', 'counter')),
  tier text NOT NULL DEFAULT 'CORE'
    CHECK (tier IN ('CORE', 'BONUS')),
  -- ISO/JS weekday integers 0 (Sun) .. 6 (Sat)
  scheduled_days smallint[] NOT NULL DEFAULT ARRAY[1, 3, 5]::smallint[],
  daily_target numeric,
  target_unit text,
  step_increment numeric NOT NULL DEFAULT 1,
  effective_from_date date,
  pending_changes jsonb,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_commitments_unique_active_preset
  ON public.commitments (user_id, activity_type)
  WHERE active = true AND activity_type <> 'custom';

CREATE TABLE IF NOT EXISTS public.activity_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  commitment_id uuid NOT NULL REFERENCES public.commitments(id) ON DELETE CASCADE,
  local_date date NOT NULL,
  status text NOT NULL
    CHECK (status IN ('in_progress', 'completed', 'rescheduled', 'missed', 'recovered')),
  -- Preserves original missed record even if recovered later
  originally_missed boolean NOT NULL DEFAULT false,
  duration_minutes integer CHECK (duration_minutes IS NULL OR duration_minutes > 0),
  amount numeric CHECK (amount IS NULL OR amount >= 0),
  notes text,
  logged_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  -- Guarantees editing or retrying a log NEVER double-counts a day
  CONSTRAINT activity_logs_one_per_day UNIQUE (user_id, commitment_id, local_date)
);

CREATE INDEX IF NOT EXISTS idx_activity_logs_user_date
  ON public.activity_logs (user_id, local_date DESC);

-- -----------------------------------------------------------------------------
-- 5. PRIVATE CHRONOLOGICAL POSTS & RESPONSES
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('photo', 'checkin')),
  caption text,
  audience text NOT NULL DEFAULT 'all_friends'
    CHECK (audience IN ('all_friends', 'close_circle')),
  -- Private object path inside Supabase Storage bucket `post-media`
  media_path text,
  commitment_log_id uuid REFERENCES public.activity_logs(id) ON DELETE SET NULL,
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_posts_feed
  ON public.posts (created_at DESC)
  WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS public.post_responses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id uuid NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  body text NOT NULL CHECK (char_length(trim(body)) > 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_post_responses_post
  ON public.post_responses (post_id, created_at ASC);

-- -----------------------------------------------------------------------------
-- 6. OPT-IN FRIEND NUDGE PERMISSIONS (Revocable anytime)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.nudge_permissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  friend_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  allow_missed_checkin_nudge boolean NOT NULL DEFAULT false,
  share_activity_name boolean NOT NULL DEFAULT false,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT nudge_not_self CHECK (member_id <> friend_id),
  CONSTRAINT nudge_unique_pair UNIQUE (member_id, friend_id)
);

-- -----------------------------------------------------------------------------
-- 7. IDEMPOTENT BILLING WEBHOOK LOG (Prevents double-extending access)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.billing_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text NOT NULL,
  external_event_id text NOT NULL,
  user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  event_type text NOT NULL,
  status text NOT NULL CHECK (status IN ('processed', 'failed', 'ignored')),
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  processed_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT billing_events_idempotent UNIQUE (provider, external_event_id)
);

-- -----------------------------------------------------------------------------
-- 8. PILOT MEASUREMENT EVENTS (Tracked by individual & by circle)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.pilot_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  circle_id text NOT NULL,
  event_name text NOT NULL
    CHECK (event_name IN (
      'joined',
      'commitment_created',
      'activity_logged',
      'post_published',
      'post_responded',
      'nudge_sent',
      'subscription_started',
      'subscription_renewed'
    )),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_pilot_events_circle_time
  ON public.pilot_events (circle_id, event_name, created_at DESC);

-- -----------------------------------------------------------------------------
-- 9. ATOMIC INVITE FUNCTIONS (Prevents double-redemption & credit leaks)
-- -----------------------------------------------------------------------------

-- Reserve an invite credit for the currently authenticated user
CREATE OR REPLACE FUNCTION public.reserve_invite(p_circle_id text DEFAULT NULL)
RETURNS public.invites
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_profile public.profiles%ROWTYPE;
  v_code text;
  v_invite public.invites%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_profile
  FROM public.profiles
  WHERE id = v_uid
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Profile not found';
  END IF;

  IF v_profile.free_invites_remaining <= 0 THEN
    RAISE EXCEPTION 'No free invitations remaining';
  END IF;

  UPDATE public.profiles
  SET free_invites_remaining = free_invites_remaining - 1,
      updated_at = now()
  WHERE id = v_uid;

  v_code := 'GRID-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));

  INSERT INTO public.invites (code, inviter_id, circle_id, status)
  VALUES (v_code, v_uid, COALESCE(p_circle_id, v_profile.circle_id), 'reserved')
  RETURNING * INTO v_invite;

  RETURN v_invite;
END;
$$;

-- Revoke a still-pending invite and restore the reserved slot
CREATE OR REPLACE FUNCTION public.revoke_invite(p_invite_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_invite public.invites%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_invite
  FROM public.invites
  WHERE id = p_invite_id
    AND inviter_id = v_uid
  FOR UPDATE;

  IF NOT FOUND OR v_invite.status <> 'reserved' THEN
    RETURN false;
  END IF;

  UPDATE public.invites
  SET status = 'revoked'
  WHERE id = p_invite_id;

  UPDATE public.profiles
  SET free_invites_remaining = free_invites_remaining + 1,
      updated_at = now()
  WHERE id = v_uid;

  RETURN true;
END;
$$;

-- Redeem a single-use invite atomically (called server-side with service_role)
CREATE OR REPLACE FUNCTION public.redeem_invite(
  p_code text,
  p_user_id uuid,
  p_display_name text,
  p_handle text,
  p_timezone text DEFAULT 'Asia/Kolkata'
)
RETURNS public.profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_invite public.invites%ROWTYPE;
  v_profile public.profiles%ROWTYPE;
BEGIN
  SELECT * INTO v_invite
  FROM public.invites
  WHERE code = trim(p_code)
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invalid invitation code';
  END IF;

  IF v_invite.status <> 'reserved' OR v_invite.redeemed_by IS NOT NULL THEN
    RAISE EXCEPTION 'Invitation has already been used or revoked';
  END IF;

  IF v_invite.expires_at IS NOT NULL AND v_invite.expires_at < now() THEN
    UPDATE public.invites SET status = 'expired' WHERE id = v_invite.id;
    RAISE EXCEPTION 'Invitation has expired';
  END IF;

  INSERT INTO public.profiles (
    id,
    display_name,
    handle,
    timezone,
    circle_id,
    trial_started_at,
    trial_ends_at,
    subscription_status
  )
  VALUES (
    p_user_id,
    trim(p_display_name),
    lower(trim(p_handle)),
    COALESCE(NULLIF(trim(p_timezone), ''), 'Asia/Kolkata'),
    v_invite.circle_id,
    now(),
    now() + interval '1 month',
    'trial'
  )
  RETURNING * INTO v_profile;

  UPDATE public.invites
  SET status = 'redeemed',
      redeemed_by = p_user_id,
      redeemed_at = now()
  WHERE id = v_invite.id;

  -- Automatically connect inviter and invitee if invited by an existing member
  IF v_invite.inviter_id IS NOT NULL AND v_invite.inviter_id <> p_user_id THEN
    INSERT INTO public.connections (user_a, user_b, requested_by, status)
    VALUES (
      LEAST(v_invite.inviter_id, p_user_id),
      GREATEST(v_invite.inviter_id, p_user_id),
      v_invite.inviter_id,
      'accepted'
    )
    ON CONFLICT (user_a, user_b) DO NOTHING;
  END IF;

  INSERT INTO public.pilot_events (user_id, circle_id, event_name, metadata)
  VALUES (
    p_user_id,
    v_invite.circle_id,
    'joined',
    jsonb_build_object('invite_id', v_invite.id, 'inviter_id', v_invite.inviter_id)
  );

  RETURN v_profile;
END;
$$;

-- Restrict redeem_invite strictly to the server-side service role
REVOKE ALL ON FUNCTION public.redeem_invite(text, uuid, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.redeem_invite(text, uuid, text, text, text) FROM anon, authenticated;

-- -----------------------------------------------------------------------------
-- 10. ROW-LEVEL SECURITY (RLS) POLICIES
-- -----------------------------------------------------------------------------
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.commitments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.post_responses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nudge_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.billing_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pilot_events ENABLE ROW LEVEL SECURITY;

-- Profiles: read self or active connections; update self
CREATE POLICY "profiles_select_self_or_friends" ON public.profiles
  FOR SELECT TO authenticated
  USING (id = auth.uid() OR public.are_connected(id, auth.uid()));

CREATE POLICY "profiles_update_self" ON public.profiles
  FOR UPDATE TO authenticated
  USING (id = auth.uid())
  WITH CHECK (id = auth.uid());

-- Invites: inviter can view their own invites (mutations go via RPCs)
CREATE POLICY "invites_select_own" ON public.invites
  FOR SELECT TO authenticated
  USING (inviter_id = auth.uid());

-- Connections: participants can view/manage their own edges
CREATE POLICY "connections_select_participant" ON public.connections
  FOR SELECT TO authenticated
  USING (user_a = auth.uid() OR user_b = auth.uid());

CREATE POLICY "connections_update_participant" ON public.connections
  FOR UPDATE TO authenticated
  USING (user_a = auth.uid() OR user_b = auth.uid())
  WITH CHECK (user_a = auth.uid() OR user_b = auth.uid());

CREATE POLICY "connections_delete_participant" ON public.connections
  FOR DELETE TO authenticated
  USING (user_a = auth.uid() OR user_b = auth.uid());

-- Commitments & Activity Logs: private by default (owner only)
CREATE POLICY "commitments_owner_all" ON public.commitments
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "activity_logs_owner_all" ON public.activity_logs
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- Posts: visible only if not deleted AND viewer is author or active non-blocked friend
CREATE POLICY "posts_select_visible" ON public.posts
  FOR SELECT TO authenticated
  USING (
    deleted_at IS NULL
    AND (author_id = auth.uid() OR public.are_connected(author_id, auth.uid()))
  );

CREATE POLICY "posts_insert_own" ON public.posts
  FOR INSERT TO authenticated
  WITH CHECK (author_id = auth.uid());

CREATE POLICY "posts_update_own" ON public.posts
  FOR UPDATE TO authenticated
  USING (author_id = auth.uid())
  WITH CHECK (author_id = auth.uid());

-- Post responses: visible/writable only on visible posts
CREATE POLICY "post_responses_select_visible" ON public.post_responses
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.posts p
      WHERE p.id = post_id
        AND p.deleted_at IS NULL
        AND (p.author_id = auth.uid() OR public.are_connected(p.author_id, auth.uid()))
    )
  );

CREATE POLICY "post_responses_insert_visible" ON public.post_responses
  FOR INSERT TO authenticated
  WITH CHECK (
    author_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.posts p
      WHERE p.id = post_id
        AND p.deleted_at IS NULL
        AND (p.author_id = auth.uid() OR public.are_connected(p.author_id, auth.uid()))
    )
  );

-- Nudge permissions: member controls opt-in/revocation; friend can read active grant
CREATE POLICY "nudge_permissions_member_all" ON public.nudge_permissions
  FOR ALL TO authenticated
  USING (member_id = auth.uid())
  WITH CHECK (member_id = auth.uid() AND public.are_connected(member_id, friend_id));

CREATE POLICY "nudge_permissions_friend_read" ON public.nudge_permissions
  FOR SELECT TO authenticated
  USING (
    friend_id = auth.uid()
    AND allow_missed_checkin_nudge = true
    AND revoked_at IS NULL
    AND public.are_connected(member_id, friend_id)
  );

-- Billing events: no client access (server/service_role only)
-- Pilot events: members can insert their own events; reading is admin/service_role
CREATE POLICY "pilot_events_insert_self" ON public.pilot_events
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

-- -----------------------------------------------------------------------------
-- 11. PRIVATE MEDIA STORAGE BUCKET (`post-media`)
-- Reads happen exclusively via /api/media/[postId] short-lived signed URLs
-- -----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public)
VALUES ('post-media', 'post-media', false)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "post_media_upload_own_folder" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'post-media'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY "post_media_delete_own_folder" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'post-media'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

-- -----------------------------------------------------------------------------
-- 12. DAILY SUMMARIES & LIVE USER STREAKS (Synced with Migrations 003 & 004)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.daily_summaries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  local_date date NOT NULL,
  required_core_count integer NOT NULL DEFAULT 0,
  completed_core_count integer NOT NULL DEFAULT 0,
  completed_bonus_count integer NOT NULL DEFAULT 0,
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

CREATE TABLE IF NOT EXISTS public.user_streaks (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  current_streak integer NOT NULL DEFAULT 0,
  longest_streak integer NOT NULL DEFAULT 0,
  total_xp integer NOT NULL DEFAULT 0,
  today_status text NOT NULL DEFAULT 'PENDING'
    CHECK (today_status IN ('PENDING', 'COMPLETED', 'REST_DAY', 'RECOVERY_WINDOW')),
  last_completed_date date,
  streak_state text NOT NULL DEFAULT 'ACTIVE'
    CHECK (streak_state IN ('ACTIVE', 'FROZEN_AT_RISK', 'RESET')),
  at_risk_date date,
  recovery_window_expires_at_utc timestamptz,
  last_reschedule_week text,
  last_forgot_override_month text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.daily_summaries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_streaks ENABLE ROW LEVEL SECURITY;

CREATE POLICY "daily_summaries_owner_all" ON public.daily_summaries
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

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

-- -----------------------------------------------------------------------------
-- 13. FOUNDER SEED EXAMPLE (Run once manually to mint your own root invite)
-- -----------------------------------------------------------------------------
-- INSERT INTO public.invites (code, inviter_id, circle_id, status, expires_at)
-- VALUES ('GRID-FOUNDER-001', NULL, 'circle_1', 'reserved', now() + interval '30 days');

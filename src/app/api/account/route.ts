import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { fetchLiveStreaksMap } from "@/lib/live-streaks";
import { avatarStoragePath, fetchAvatarsMap } from "@/lib/avatars";

export async function GET() {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ authenticated: false }, { status: 200 });
  }

  const { data: profile, error } = await supabase
    .from("profiles")
    .select(
      "id, display_name, handle, timezone, circle_id, trial_started_at, trial_ends_at, subscription_status, plan_tier, notifications_enabled, quiet_hours_start, quiet_hours_end, free_invites_remaining"
    )
    .eq("id", user.id)
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const [streakMap, avatarMap] = await Promise.all([
    fetchLiveStreaksMap(supabase, [user.id]),
    fetchAvatarsMap(supabase, [user.id]),
  ]);
  const liveStreak = streakMap.get(user.id) ?? {
    currentStreak: 0,
    todayStatus: "PENDING" as const,
  };
  const avatarUrl = avatarMap.get(user.id) ?? null;

  return NextResponse.json(
    {
      authenticated: true,
      userId: user.id,
      email: user.email,
      avatarUrl,
      profile,
      liveStreak,
    },
    { headers: { "Cache-Control": "no-store, private" } }
  );
}

export async function PATCH(request: Request) {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: {
    notificationsEnabled?: boolean;
    quietHoursStart?: string;
    quietHoursEnd?: string;
  };
  try {
    body = (await request.json()) as {
      notificationsEnabled?: boolean;
      quietHoursStart?: string;
      quietHoursEnd?: string;
    };
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  const updates: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };

  if (typeof body.notificationsEnabled === "boolean") {
    updates.notifications_enabled = body.notificationsEnabled;
  }
  if (body.quietHoursStart && /^\d{2}:\d{2}/.test(body.quietHoursStart)) {
    updates.quiet_hours_start = body.quietHoursStart;
  }
  if (body.quietHoursEnd && /^\d{2}:\d{2}/.test(body.quietHoursEnd)) {
    updates.quiet_hours_end = body.quietHoursEnd;
  }

  const { error } = await supabase
    .from("profiles")
    .update(updates)
    .eq("id", user.id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}

/**
 * Always-accessible permanent account deletion (even after trial/plan expiry).
 * Cleans up all private storage objects before deleting the auth user.
 */
export async function DELETE() {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const admin = createAdminSupabaseClient();

  // Remove all private media files uploaded by this user
  const { data: mediaFiles } = await admin.storage
    .from("post-media")
    .list(user.id, { limit: 1000 });

  if (mediaFiles && mediaFiles.length > 0) {
    const paths = mediaFiles.map((f) => `${user.id}/${f.name}`);
    await admin.storage.from("post-media").remove(paths);
  }
  await admin.storage.from("post-media").remove([avatarStoragePath(user.id)]);

  // Delete auth user (cascades profiles, posts, logs, commitments, connections)
  const { error } = await admin.auth.admin.deleteUser(user.id);
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  await supabase.auth.signOut();
  return NextResponse.json({ ok: true });
}

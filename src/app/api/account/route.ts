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

  const [
    profileRes,
    statusRes,
    streakMap,
    avatarMap,
  ] = await Promise.all([
    supabase
      .from("profiles")
      .select(
        "id, display_name, handle, timezone, circle_id, trial_started_at, trial_ends_at, subscription_status, plan_tier, notifications_enabled, quiet_hours_start, quiet_hours_end, free_invites_remaining"
      )
      .eq("id", user.id)
      .maybeSingle(),
    supabase
      .from("profiles")
      .select("status_text")
      .eq("id", user.id)
      .maybeSingle(),
    fetchLiveStreaksMap(supabase, [user.id]),
    fetchAvatarsMap(supabase, [user.id]),
  ]);

  if (profileRes.error) {
    return NextResponse.json(
      { error: profileRes.error.message },
      { status: 500 }
    );
  }

  const metaStatus =
    typeof user.user_metadata?.status_text === "string"
      ? user.user_metadata.status_text
      : "";
  const statusText =
    !statusRes.error && statusRes.data
      ? ((statusRes.data as { status_text?: string | null }).status_text ?? "")
      : metaStatus;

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
      statusText,
      profile: profileRes.data,
      liveStreak,
    },
    { headers: { "Cache-Control": "no-store, private" } }
  );
}

function sanitizeHandle(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^@+/, "")
    .replace(/[^a-z0-9_]/g, "");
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
    firstName?: string;
    lastName?: string;
    handle?: string;
    statusText?: string;
    notificationsEnabled?: boolean;
    quietHoursStart?: string;
    quietHoursEnd?: string;
  };
  try {
    body = (await request.json()) as {
      firstName?: string;
      lastName?: string;
      handle?: string;
      statusText?: string;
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

  if (body.firstName !== undefined || body.lastName !== undefined) {
    const first = (body.firstName ?? "").trim();
    const last = (body.lastName ?? "").trim();
    const combined = [first, last].filter(Boolean).join(" ").trim();
    if (combined.length < 2) {
      return NextResponse.json(
        { error: "Please enter at least 2 characters for your name." },
        { status: 400 }
      );
    }
    if (combined.length > 60) {
      return NextResponse.json(
        { error: "Name must be 60 characters or fewer." },
        { status: 400 }
      );
    }
    updates.display_name = combined;
  }

  if (body.handle !== undefined) {
    const cleanHandle = sanitizeHandle(body.handle);
    if (cleanHandle.length < 2 || cleanHandle.length > 30) {
      return NextResponse.json(
        {
          error:
            "Username must be 2–30 characters using letters, numbers, or underscores.",
        },
        { status: 400 }
      );
    }
    const admin = createAdminSupabaseClient();
    const { data: taken } = await admin
      .from("profiles")
      .select("id")
      .eq("handle", cleanHandle)
      .neq("id", user.id)
      .maybeSingle();

    if (taken) {
      return NextResponse.json(
        { error: `Username @${cleanHandle} is already taken.` },
        { status: 409 }
      );
    }
    updates.handle = cleanHandle;
  }

  let cleanStatus: string | undefined;
  if (body.statusText !== undefined) {
    const trimmed = body.statusText.trim();
    if (trimmed.length > 200) {
      return NextResponse.json(
        { error: "Status must be 200 characters or fewer." },
        { status: 400 }
      );
    }
    cleanStatus = trimmed;
  }

  if (typeof body.notificationsEnabled === "boolean") {
    updates.notifications_enabled = body.notificationsEnabled;
  }
  if (body.quietHoursStart && /^\d{2}:\d{2}/.test(body.quietHoursStart)) {
    updates.quiet_hours_start = body.quietHoursStart;
  }
  if (body.quietHoursEnd && /^\d{2}:\d{2}/.test(body.quietHoursEnd)) {
    updates.quiet_hours_end = body.quietHoursEnd;
  }

  let updatedProfile: {
    id: string;
    display_name: string;
    handle: string;
  } | null = null;

  const hasBaseProfileUpdates = Object.keys(updates).length > 1;
  if (hasBaseProfileUpdates) {
    const { data: updated, error } = await supabase
      .from("profiles")
      .update(updates)
      .eq("id", user.id)
      .select("id, display_name, handle")
      .maybeSingle();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    updatedProfile = updated;
  }

  if (cleanStatus !== undefined) {
    const admin = createAdminSupabaseClient();
    const { error: statusColErr } = await admin
      .from("profiles")
      .update({
        status_text: cleanStatus || null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", user.id);

    // Always mirror to user_metadata so Status works seamlessly even before Migration 007
    const { error: metaErr } = await admin.auth.admin.updateUserById(user.id, {
      user_metadata: {
        ...(user.user_metadata ?? {}),
        status_text: cleanStatus,
      },
    });

    if (statusColErr && metaErr) {
      return NextResponse.json(
        { error: metaErr.message || "Could not save status." },
        { status: 500 }
      );
    }
  }

  return NextResponse.json({
    ok: true,
    profile: updatedProfile,
    statusText: cleanStatus,
  });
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

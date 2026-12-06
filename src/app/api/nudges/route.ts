import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";

/**
 * Enforces Grid's opt-in nudge acceptance criterion:
 * Only a member who explicitly opted in for a specific friend (and has not
 * revoked permission) can trigger a friend-facing habit check-in nudge.
 */
export async function POST(request: Request) {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: { friendId?: string; localDate?: string };
  try {
    body = (await request.json()) as { friendId?: string; localDate?: string };
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  const friendId = body.friendId?.trim();
  if (!friendId) {
    return NextResponse.json(
      { error: "friendId is required." },
      { status: 400 }
    );
  }

  const { data: permission } = await supabase
    .from("nudge_permissions")
    .select("id, allow_missed_checkin_nudge, revoked_at")
    .eq("member_id", user.id)
    .eq("friend_id", friendId)
    .maybeSingle();

  if (
    !permission ||
    !permission.allow_missed_checkin_nudge ||
    permission.revoked_at !== null
  ) {
    return NextResponse.json(
      {
        error:
          "Nudge permission is not enabled for this friend (or was revoked).",
      },
      { status: 403 }
    );
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("circle_id")
    .eq("id", user.id)
    .maybeSingle();

  await supabase.from("pilot_events").insert({
    user_id: user.id,
    circle_id: profile?.circle_id ?? "circle_1",
    event_name: "nudge_sent",
    metadata: {
      friend_id: friendId,
      local_date: body.localDate ?? new Date().toISOString().slice(0, 10),
    },
  });

  return NextResponse.json({ ok: true });
}

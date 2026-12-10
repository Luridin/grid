import { after, NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { sendNotificationAndPush } from "@/lib/notifications";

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

  const [{ data: permission }, { data: profile }] = await Promise.all([
    supabase
      .from("nudge_permissions")
      .select("id, allow_missed_checkin_nudge, revoked_at")
      .eq("member_id", user.id)
      .eq("friend_id", friendId)
      .maybeSingle(),
    supabase
      .from("profiles")
      .select("circle_id, display_name")
      .eq("id", user.id)
      .maybeSingle(),
  ]);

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

  const actorName = profile?.display_name ?? "A friend";
  const circleId = profile?.circle_id ?? "circle_1";
  const localDate = body.localDate ?? new Date().toISOString().slice(0, 10);

  after(async () => {
    try {
      const bgSupabase = await createServerSupabaseClient();
      await bgSupabase.from("pilot_events").insert({
        user_id: user.id,
        circle_id: circleId,
        event_name: "nudge_sent",
        metadata: { friend_id: friendId, local_date: localDate },
      });

      await sendNotificationAndPush({
        recipientId: friendId,
        actorId: user.id,
        kind: "nudge",
        pushTitle: `${actorName} asked for a check-in`,
        preview: "asked you to check in on their habits today",
        pushUrl: "/",
      });
    } catch {
      // Non-critical
    }
  });

  return NextResponse.json({ ok: true });
}

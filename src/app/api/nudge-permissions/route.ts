import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function PATCH(request: Request) {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: { friendId?: string; enabled?: boolean };
  try {
    body = (await request.json()) as { friendId?: string; enabled?: boolean };
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  const friendId = body.friendId?.trim();
  const enabled = Boolean(body.enabled);

  if (!friendId) {
    return NextResponse.json(
      { error: "friendId is required." },
      { status: 400 }
    );
  }

  const now = new Date().toISOString();
  const { error } = await supabase.from("nudge_permissions").upsert(
    {
      member_id: user.id,
      friend_id: friendId,
      allow_missed_checkin_nudge: enabled,
      share_activity_name: enabled,
      revoked_at: enabled ? null : now,
      updated_at: now,
    },
    { onConflict: "member_id,friend_id" }
  );

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 403 });
  }

  return NextResponse.json({ ok: true, enabled });
}

import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";

function orderedPair(a: string, b: string): [string, string] {
  return a < b ? [a, b] : [b, a];
}

/**
 * PATCH /api/connections/[friendId] -> Block a connection.
 * Immediately revokes feed & media visibility and stops future nudges.
 */
export async function PATCH(
  _request: Request,
  context: { params: Promise<{ friendId: string }> }
) {
  const { friendId } = await context.params;
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const [userA, userB] = orderedPair(user.id, friendId);
  const now = new Date().toISOString();

  // Revoke nudge permissions BEFORE blocking while `are_connected` is still true
  await supabase
    .from("nudge_permissions")
    .update({
      allow_missed_checkin_nudge: false,
      revoked_at: now,
      updated_at: now,
    })
    .eq("member_id", user.id)
    .eq("friend_id", friendId);

  const { error } = await supabase
    .from("connections")
    .update({
      status: "blocked",
      blocked_by: user.id,
      updated_at: now,
    })
    .eq("user_a", userA)
    .eq("user_b", userB);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}

/**
 * DELETE /api/connections/[friendId] -> Remove connection & revoke nudges.
 */
export async function DELETE(
  _request: Request,
  context: { params: Promise<{ friendId: string }> }
) {
  const { friendId } = await context.params;
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const [userA, userB] = orderedPair(user.id, friendId);
  const now = new Date().toISOString();

  await supabase
    .from("nudge_permissions")
    .update({
      allow_missed_checkin_nudge: false,
      revoked_at: now,
      updated_at: now,
    })
    .eq("member_id", user.id)
    .eq("friend_id", friendId);

  const { error } = await supabase
    .from("connections")
    .delete()
    .eq("user_a", userA)
    .eq("user_b", userB);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}

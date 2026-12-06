import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";

/**
 * Always-accessible JSON export of the member's own Grid data
 * (remains reachable even when trial or subscription has expired).
 */
export async function GET() {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const [
    { data: profile },
    { data: commitments },
    { data: activityLogs },
    { data: posts },
    { data: responses },
    { data: invites },
    { data: nudgePermissions },
  ] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", user.id).maybeSingle(),
    supabase.from("commitments").select("*").eq("user_id", user.id),
    supabase
      .from("activity_logs")
      .select("*")
      .eq("user_id", user.id)
      .order("local_date", { ascending: false }),
    supabase
      .from("posts")
      .select("id, kind, caption, audience, created_at, deleted_at")
      .eq("author_id", user.id)
      .order("created_at", { ascending: false }),
    supabase
      .from("post_responses")
      .select("id, post_id, body, created_at")
      .eq("author_id", user.id)
      .order("created_at", { ascending: false }),
    supabase
      .from("invites")
      .select("id, code, status, created_at, redeemed_at")
      .eq("inviter_id", user.id),
    supabase
      .from("nudge_permissions")
      .select("friend_id, allow_missed_checkin_nudge, share_activity_name, revoked_at")
      .eq("member_id", user.id),
  ]);

  const payload = {
    exported_at: new Date().toISOString(),
    account_email: user.email,
    profile,
    commitments: commitments ?? [],
    activity_logs: activityLogs ?? [],
    posts: posts ?? [],
    post_responses: responses ?? [],
    invites: invites ?? [],
    nudge_permissions: nudgePermissions ?? [],
  };

  return new NextResponse(JSON.stringify(payload, null, 2), {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": 'attachment; filename="grid-account-export.json"',
      "Cache-Control": "no-store, private",
    },
  });
}

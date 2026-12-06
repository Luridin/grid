import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ authenticated: false }, { status: 200 });
  }

  const { searchParams } = new URL(request.url);
  const localDate =
    searchParams.get("date") || new Date().toISOString().slice(0, 10);

  // Ensure a resistance_training commitment exists for pilot users
  let { data: commitment } = await supabase
    .from("commitments")
    .select("id, activity_type, scheduled_days, active")
    .eq("user_id", user.id)
    .eq("activity_type", "resistance_training")
    .maybeSingle();

  if (!commitment) {
    const { data: created } = await supabase
      .from("commitments")
      .insert({
        user_id: user.id,
        activity_type: "resistance_training",
        scheduled_days: [1, 3, 5],
        active: true,
      })
      .select("id, activity_type, scheduled_days, active")
      .single();
    commitment = created;
  }

  const [{ data: logs }, { data: nudgeRows }] = await Promise.all([
    commitment
      ? supabase
          .from("activity_logs")
          .select(
            "id, local_date, status, originally_missed, duration_minutes, notes, updated_at"
          )
          .eq("user_id", user.id)
          .eq("commitment_id", commitment.id)
          .order("local_date", { ascending: false })
          .limit(14)
      : Promise.resolve({ data: [] }),
    supabase
      .from("nudge_permissions")
      .select(
        `
        friend_id,
        allow_missed_checkin_nudge,
        revoked_at,
        friend:profiles!nudge_permissions_friend_id_fkey (
          id,
          display_name,
          handle
        )
      `
      )
      .eq("member_id", user.id)
      .eq("allow_missed_checkin_nudge", true)
      .is("revoked_at", null),
  ]);

  const todayLog =
    (logs ?? []).find((l) => l.local_date === localDate) ?? null;

  const optedInFriends = (nudgeRows ?? [])
    .map((row) => {
      const friend = Array.isArray(row.friend) ? row.friend[0] : row.friend;
      if (!friend) return null;
      return {
        id: friend.id,
        displayName: friend.display_name,
        handle: friend.handle,
      };
    })
    .filter(Boolean);

  return NextResponse.json(
    {
      authenticated: true,
      commitment,
      todayLog,
      recentLogs: logs ?? [],
      optedInFriends,
    },
    { headers: { "Cache-Control": "no-store, private" } }
  );
}

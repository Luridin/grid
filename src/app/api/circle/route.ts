import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { fetchLiveStreaksMap, type LiveStreakBadgeData } from "@/lib/live-streaks";

export async function GET() {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ authenticated: false }, { status: 200 });
  }

  const [
    { data: profile },
    { data: invites },
    { data: connections },
    { data: nudgePerms },
  ] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, free_invites_remaining, circle_id")
      .eq("id", user.id)
      .maybeSingle(),
    supabase
      .from("invites")
      .select("id, code, status, created_at, redeemed_at, expires_at")
      .eq("inviter_id", user.id)
      .order("created_at", { ascending: false }),
    supabase
      .from("connections")
      .select("id, user_a, user_b, status")
      .eq("status", "accepted")
      .or(`user_a.eq.${user.id},user_b.eq.${user.id}`),
    supabase
      .from("nudge_permissions")
      .select("friend_id, allow_missed_checkin_nudge, revoked_at")
      .eq("member_id", user.id),
  ]);

  const friendIds = (connections ?? []).map((c) =>
    c.user_a === user.id ? c.user_b : c.user_a
  );

  const nudgeMap = new Map(
    (nudgePerms ?? []).map((p) => [
      p.friend_id,
      Boolean(p.allow_missed_checkin_nudge && p.revoked_at === null),
    ])
  );

  let friends: {
    id: string;
    displayName: string;
    handle: string;
    nudgeOptIn: boolean;
    liveStreak: LiveStreakBadgeData;
  }[] = [];

  const streakMap = await fetchLiveStreaksMap(supabase, [
    user.id,
    ...friendIds,
  ]);
  const liveStreaks = Object.fromEntries(streakMap.entries());

  if (friendIds.length > 0) {
    const { data: friendProfiles } = await supabase
      .from("profiles")
      .select("id, display_name, handle")
      .in("id", friendIds);

    friends = (friendProfiles ?? []).map((fp) => ({
      id: fp.id,
      displayName: fp.display_name,
      handle: fp.handle,
      nudgeOptIn: nudgeMap.get(fp.id) ?? false,
      liveStreak: streakMap.get(fp.id) ?? {
        currentStreak: 0,
        todayStatus: "PENDING",
      },
    }));
  }

  return NextResponse.json(
    {
      authenticated: true,
      freeInvitesRemaining: profile?.free_invites_remaining ?? 0,
      invites: invites ?? [],
      friends,
      liveStreaks,
    },
    { headers: { "Cache-Control": "no-store, private" } }
  );
}

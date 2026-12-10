import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import {
  fetchLiveStreaksMap,
  type LiveStreakBadgeData,
} from "@/lib/live-streaks";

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
      .select(
        "id, user_a, user_b, status, introduced_by, accepted_by_a, accepted_by_b, created_at"
      )
      .in("status", ["accepted", "pending"])
      .or(`user_a.eq.${user.id},user_b.eq.${user.id}`),
    supabase
      .from("nudge_permissions")
      .select("friend_id, allow_missed_checkin_nudge, revoked_at")
      .eq("member_id", user.id),
  ]);

  const acceptedConns = (connections ?? []).filter(
    (c) => c.status === "accepted"
  );
  const pendingConns = (connections ?? []).filter(
    (c) => c.status === "pending"
  );

  const friendIds = acceptedConns.map((c) =>
    c.user_a === user.id ? c.user_b : c.user_a
  );

  const nudgeMap = new Map(
    (nudgePerms ?? []).map((p) => [
      p.friend_id,
      Boolean(p.allow_missed_checkin_nudge && p.revoked_at === null),
    ])
  );

  // Collect IDs needed for pending introduction display (names only, no streak leaked before acceptance!)
  const pendingOtherIds = pendingConns.map((c) =>
    c.user_a === user.id ? c.user_b : c.user_a
  );
  const introducerIds = pendingConns
    .map((c) => c.introduced_by)
    .filter((id): id is string => Boolean(id));

  const admin = createAdminSupabaseClient();
  const [streakMap, friendProfilesRes, pendingProfilesRes] = await Promise.all([
    fetchLiveStreaksMap(supabase, [user.id, ...friendIds]),
    friendIds.length > 0
      ? supabase
          .from("profiles")
          .select("id, display_name, handle")
          .in("id", friendIds)
      : Promise.resolve({ data: [] }),
    pendingOtherIds.length > 0
      ? admin
          .from("profiles")
          .select("id, display_name, handle")
          .in("id", Array.from(new Set([...pendingOtherIds, ...introducerIds])))
      : Promise.resolve({ data: [] }),
  ]);

  const liveStreaks = Object.fromEntries(streakMap.entries());

  const friends: {
    id: string;
    displayName: string;
    handle: string;
    nudgeOptIn: boolean;
    liveStreak: LiveStreakBadgeData;
  }[] = (friendProfilesRes.data ?? []).map((fp) => ({
    id: fp.id,
    displayName: fp.display_name,
    handle: fp.handle,
    nudgeOptIn: nudgeMap.get(fp.id) ?? false,
    liveStreak: streakMap.get(fp.id) ?? {
      currentStreak: 0,
      todayStatus: "PENDING",
    },
  }));

  const pendingProfileMap = new Map(
    (pendingProfilesRes.data ?? []).map((p) => [p.id, p])
  );

  const pendingIntroductions = pendingConns.map((c) => {
    const isUserA = c.user_a === user.id;
    const otherId = isUserA ? c.user_b : c.user_a;
    const other = pendingProfileMap.get(otherId);
    const introducer = c.introduced_by
      ? pendingProfileMap.get(c.introduced_by)
      : null;
    const iAccepted = isUserA
      ? Boolean(c.accepted_by_a)
      : Boolean(c.accepted_by_b);

    return {
      id: c.id,
      otherUserId: otherId,
      otherName: other?.display_name ?? "Member",
      otherHandle: other?.handle ?? "member",
      introducerName: introducer?.display_name ?? null,
      iAccepted,
      createdAt: c.created_at,
    };
  });

  return NextResponse.json(
    {
      authenticated: true,
      freeInvitesRemaining: profile?.free_invites_remaining ?? 0,
      invites: invites ?? [],
      friends,
      pendingIntroductions,
      liveStreaks,
    },
    { headers: { "Cache-Control": "no-store, private" } }
  );
}

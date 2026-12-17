import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import {
  fetchLiveStreaksMap,
  type LiveStreakBadgeData,
} from "@/lib/live-streaks";
import { fetchAvatarsMap } from "@/lib/avatars";
import { isFounderEmail } from "@/lib/founder";

type ConnectionRow = {
  id: string;
  user_a: string;
  user_b: string;
  status: string;
  introduced_by: string | null;
  accepted_by_a?: boolean | null;
  accepted_by_b?: boolean | null;
  created_at: string;
};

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
    { data: rawInvites },
    connectionsRes,
    { data: nudgePerms },
  ] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, free_invites_remaining, circle_id")
      .eq("id", user.id)
      .maybeSingle(),
    supabase
      .from("invites")
      .select(
        "id, code, status, redeemed_by, created_at, redeemed_at, expires_at"
      )
      .eq("inviter_id", user.id)
      .order("created_at", { ascending: false }),
    supabase
      .from("connections")
      .select(
        "id, user_a, user_b, status, introduced_by, accepted_by_a, accepted_by_b, created_at"
      )
      .in("status", ["accepted", "pending", "blocked"])
      .or(`user_a.eq.${user.id},user_b.eq.${user.id}`),
    supabase
      .from("nudge_permissions")
      .select("friend_id, allow_missed_checkin_nudge, revoked_at")
      .eq("member_id", user.id),
  ]);

  // Graceful fallback if Migration 005 (`accepted_by_a`, `accepted_by_b`) hasn't been applied yet
  let connections: ConnectionRow[] =
    (connectionsRes.data as ConnectionRow[] | null) ?? [];
  if (connectionsRes.error) {
    const fallback = await supabase
      .from("connections")
      .select("id, user_a, user_b, status, introduced_by, created_at")
      .in("status", ["accepted", "pending", "blocked"])
      .or(`user_a.eq.${user.id},user_b.eq.${user.id}`);
    connections = (fallback.data as ConnectionRow[] | null) ?? [];
  }

  const admin = createAdminSupabaseClient();

  // Self-heal any redeemed invite missing a connection row (strictly preserving blocked pairs)
  const knownPeerIds = new Set(
    connections.map((c) => (c.user_a === user.id ? c.user_b : c.user_a))
  );
  const missingInvitees = (rawInvites ?? [])
    .filter(
      (inv) =>
        inv.status === "redeemed" &&
        inv.redeemed_by &&
        inv.redeemed_by !== user.id &&
        !knownPeerIds.has(inv.redeemed_by)
    )
    .map((inv) => inv.redeemed_by as string);

  if (missingInvitees.length > 0) {
    const rowsToInsert = Array.from(new Set(missingInvitees)).map(
      (inviteeId) => {
        const [userA, userB] =
          user.id < inviteeId ? [user.id, inviteeId] : [inviteeId, user.id];
        return {
          user_a: userA,
          user_b: userB,
          requested_by: user.id,
          status: "accepted" as const,
        };
      }
    );

    await admin
      .from("connections")
      .upsert(rowsToInsert, { onConflict: "user_a,user_b", ignoreDuplicates: true });

    for (const row of rowsToInsert) {
      connections.push({
        id: `${row.user_a}:${row.user_b}`,
        user_a: row.user_a,
        user_b: row.user_b,
        status: "accepted",
        introduced_by: null,
        created_at: new Date().toISOString(),
      });
    }
  }

  const acceptedConns = connections.filter((c) => c.status === "accepted");
  const pendingConns = connections.filter((c) => c.status === "pending");

  const friendIds = Array.from(
    new Set(
      acceptedConns.map((c) => (c.user_a === user.id ? c.user_b : c.user_a))
    )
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

  const [streakMap, avatarMap, friendProfilesRes, pendingProfilesRes] =
    await Promise.all([
      fetchLiveStreaksMap(supabase, [user.id, ...friendIds]),
      fetchAvatarsMap(admin, [...friendIds, ...pendingOtherIds]),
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

  const invites = (rawInvites ?? []).map((inv) => ({
    id: inv.id,
    code: inv.code,
    status: inv.status,
    created_at: inv.created_at,
    redeemed_at: inv.redeemed_at,
    expires_at: inv.expires_at,
  }));

  const liveStreaks = Object.fromEntries(streakMap.entries());

  const friends: {
    id: string;
    displayName: string;
    handle: string;
    avatarUrl: string | null;
    nudgeOptIn: boolean;
    liveStreak: LiveStreakBadgeData;
  }[] = (friendProfilesRes.data ?? []).map((fp) => ({
    id: fp.id,
    displayName: fp.display_name,
    handle: fp.handle,
    avatarUrl: avatarMap.get(fp.id) ?? null,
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
      otherAvatarUrl: avatarMap.get(otherId) ?? null,
      introducerName: introducer?.display_name ?? null,
      iAccepted,
      createdAt: c.created_at,
    };
  });

  const unlimitedInvites = isFounderEmail(user.email);

  return NextResponse.json(
    {
      authenticated: true,
      freeInvitesRemaining: profile?.free_invites_remaining ?? 0,
      unlimitedInvites,
      invites: invites ?? [],
      friends,
      pendingIntroductions,
      liveStreaks,
    },
    { headers: { "Cache-Control": "no-store, private" } }
  );
}

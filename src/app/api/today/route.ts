import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { reconcileDailyState } from "@/lib/gamification";
import { shiftIsoDate } from "@/lib/habit-metrics";
import { fetchLiveStreaksMap } from "@/lib/live-streaks";
import { fetchAvatarsMap } from "@/lib/avatars";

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
  const hourParam = Number.parseInt(searchParams.get("hour") ?? "", 10);
  const localHour =
    Number.isFinite(hourParam) && hourParam >= 0 && hourParam <= 23
      ? hourParam
      : 12;

  const [state, { data: nudgeRows }] = await Promise.all([
    reconcileDailyState(supabase, user.id, localDate, localHour),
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

  const optedInFriendIds = (nudgeRows ?? []).map((r) => r.friend_id);
  const [friendStreakMap, friendAvatarMap] =
    optedInFriendIds.length > 0
      ? await Promise.all([
          fetchLiveStreaksMap(supabase, optedInFriendIds),
          fetchAvatarsMap(supabase, optedInFriendIds),
        ])
      : [new Map(), new Map<string, string | null>()];

  friendStreakMap.set(user.id, {
    currentStreak: state.streak.current_streak,
    todayStatus: state.streak.today_status ?? "PENDING",
  });

  const optedInFriends = (nudgeRows ?? [])
    .map((row) => {
      const friend = Array.isArray(row.friend) ? row.friend[0] : row.friend;
      if (!friend) return null;
      return {
        id: friend.id,
        displayName: friend.display_name,
        handle: friend.handle,
        avatarUrl: friendAvatarMap.get(friend.id) ?? null,
        liveStreak: friendStreakMap.get(friend.id) ?? {
          currentStreak: 0,
          todayStatus: "PENDING" as const,
        },
      };
    })
    .filter(Boolean);

  return NextResponse.json(
    {
      authenticated: true,
      userId: user.id,
      localDate,
      yesterdayDate: shiftIsoDate(localDate, -1),
      commitments: state.commitments,
      todayLogsByCommitment: state.todayLogsByCommitment,
      yesterdayLogsByCommitment: state.yesterdayLogsByCommitment,
      todaySummary: state.todaySummary,
      yesterdaySummary: state.yesterdaySummary,
      streak: state.streak,
      graceWindowOpenForYesterday: state.graceWindowOpenForYesterday,
      canRescheduleStrengthThisWeek: state.canRescheduleStrengthThisWeek,
      canUseMonthlyForgotOverride: state.canUseMonthlyForgotOverride,
      recoveryPriceInr: state.recoveryPriceInr,
      last7Days: state.last7Days,
      optedInFriends,
      liveStreaks: Object.fromEntries(friendStreakMap.entries()),
    },
    { headers: { "Cache-Control": "no-store, private" } }
  );
}

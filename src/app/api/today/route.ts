import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { reconcileDailyState } from "@/lib/gamification";
import { dayOfWeekForIsoDate, shiftIsoDate } from "@/lib/habit-metrics";
import { fetchLiveStreaksMap } from "@/lib/live-streaks";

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

  const summaryByDate = new Map(
    state.recentSummaries.map((s) => [s.local_date, s])
  );

  // Build last 7 days strip from authoritative daily_summaries
  const last7Days = [];
  for (let offset = -6; offset <= 0; offset += 1) {
    const iso = shiftIsoDate(localDate, offset);
    const s = summaryByDate.get(iso);
    const dow = dayOfWeekForIsoDate(iso);

    let tileState:
      | "COMPLETED"
      | "RECOVERED"
      | "PARTIAL"
      | "REST_DAY"
      | "MISSED"
      | "PENDING";

    if (!s) {
      tileState = iso === localDate ? "PENDING" : "REST_DAY";
    } else if (s.status === "COMPLETED") {
      tileState = "COMPLETED";
    } else if (s.status === "RECOVERED") {
      tileState = "RECOVERED";
    } else if (s.status === "REST_DAY") {
      tileState = "REST_DAY";
    } else if (s.status === "MISSED") {
      tileState = s.completed_core_count > 0 ? "PARTIAL" : "MISSED";
    } else {
      tileState = s.completed_core_count > 0 ? "PARTIAL" : "PENDING";
    }

    last7Days.push({
      date: iso,
      dow,
      requiredCoreCount: s?.required_core_count ?? 0,
      completedCoreCount: s?.completed_core_count ?? 0,
      xpEarned: s?.xp_earned ?? 0,
      status: tileState,
    });
  }

  const optedInFriendIds = (nudgeRows ?? []).map((r) => r.friend_id);
  const friendStreakMap = await fetchLiveStreaksMap(supabase, [
    user.id,
    ...optedInFriendIds,
  ]);

  const optedInFriends = (nudgeRows ?? [])
    .map((row) => {
      const friend = Array.isArray(row.friend) ? row.friend[0] : row.friend;
      if (!friend) return null;
      return {
        id: friend.id,
        displayName: friend.display_name,
        handle: friend.handle,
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
      last7Days,
      optedInFriends,
      liveStreaks: Object.fromEntries(friendStreakMap.entries()),
    },
    { headers: { "Cache-Control": "no-store, private" } }
  );
}

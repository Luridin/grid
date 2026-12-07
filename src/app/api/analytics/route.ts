import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { defaultTitleForType } from "@/lib/activities";
import {
  dayOfWeekForIsoDate,
  isCompletedStatus,
  shiftIsoDate,
  type ActivityLogRecord,
  type CommitmentRecord,
} from "@/lib/habit-metrics";
import type { DailySummaryRow, UserStreakRow } from "@/lib/gamification";

export async function GET(request: Request) {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ authenticated: false }, { status: 200 });
  }

  const { searchParams } = new URL(request.url);
  const todayIso =
    searchParams.get("date") || new Date().toISOString().slice(0, 10);

  const [
    { data: rawCommitments },
    { data: rawLogs },
    { data: rawSummaries },
    { data: rawStreak },
  ] = await Promise.all([
    supabase
      .from("commitments")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: true }),
    supabase
      .from("activity_logs")
      .select(
        "id, commitment_id, local_date, status, originally_missed, duration_minutes, amount, notes, logged_at, updated_at"
      )
      .eq("user_id", user.id)
      .order("local_date", { ascending: false }),
    supabase
      .from("daily_summaries")
      .select("*")
      .eq("user_id", user.id)
      .gte("local_date", shiftIsoDate(todayIso, -60))
      .order("local_date", { ascending: false }),
    supabase
      .from("user_streaks")
      .select("*")
      .eq("user_id", user.id)
      .maybeSingle(),
  ]);

  const commitments: (CommitmentRecord & { tier: string })[] = (
    rawCommitments ?? []
  ).map((c) => {
    const rec = c as CommitmentRecord & { tier?: string };
    return {
      ...rec,
      tier: rec.tier === "BONUS" ? "BONUS" : "CORE",
      title: rec.title || defaultTitleForType(rec.activity_type),
      tracking_method: rec.tracking_method || "duration",
      daily_target:
        rec.daily_target !== null && rec.daily_target !== undefined
          ? Number(rec.daily_target)
          : null,
    };
  });

  const logs: ActivityLogRecord[] = (rawLogs ?? []).map((l) => ({
    ...l,
    amount:
      l.amount !== null && l.amount !== undefined ? Number(l.amount) : null,
  }));

  const summaries = (rawSummaries ?? []) as DailySummaryRow[];
  const summaryByDate = new Map(summaries.map((s) => [s.local_date, s]));
  const streak = (rawStreak as UserStreakRow | null) ?? null;

  const completedLogs = logs.filter((l) => isCompletedStatus(l.status));
  const uniqueActiveDays = new Set(completedLogs.map((l) => l.local_date));
  const totalActiveMinutes = logs.reduce(
    (sum, l) => sum + (l.duration_minutes ?? 0),
    0
  );

  const logByKey = new Map<string, ActivityLogRecord>();
  for (const l of logs) {
    logByKey.set(`${l.commitment_id}:${l.local_date}`, l);
  }

  // 28-day History Grid using authoritative daily_summaries (Honest History: COMPLETED vs RECOVERED vs PARTIAL vs REST_DAY vs MISSED)
  const heatmap28d = [];
  const activeCommitments = commitments.filter((c) => c.active);
  for (let offset = -27; offset <= 0; offset += 1) {
    const iso = shiftIsoDate(todayIso, offset);
    const dow = dayOfWeekForIsoDate(iso);
    const s = summaryByDate.get(iso);

    if (s) {
      const tileStatus =
        s.status === "COMPLETED"
          ? ("COMPLETED" as const)
          : s.status === "RECOVERED"
            ? ("RECOVERED" as const)
            : s.status === "REST_DAY"
              ? ("REST_DAY" as const)
              : s.status === "MISSED"
                ? s.completed_core_count > 0
                  ? ("PARTIAL" as const)
                  : ("MISSED" as const)
                : s.completed_core_count > 0
                  ? ("PARTIAL" as const)
                  : ("PENDING" as const);

      heatmap28d.push({
        date: iso,
        dow,
        dueCount: s.required_core_count,
        completedCount: s.completed_core_count,
        xpEarned: s.xp_earned,
        status: tileStatus,
      });
    } else {
      const anyCompleted = commitments.filter((c) =>
        isCompletedStatus(logByKey.get(`${c.id}:${iso}`)?.status)
      ).length;
      heatmap28d.push({
        date: iso,
        dow,
        dueCount: 0,
        completedCount: anyCompleted,
        xpEarned: 0,
        status:
          anyCompleted > 0
            ? ("COMPLETED" as const)
            : iso === todayIso
              ? ("PENDING" as const)
              : ("REST_DAY" as const),
      });
    }
  }

  // 30-day consistency across active commitments
  let scheduled30dTotal = 0;
  let completed30dTotal = 0;
  for (let offset = -29; offset <= 0; offset += 1) {
    const iso = shiftIsoDate(todayIso, offset);
    const dow = dayOfWeekForIsoDate(iso);
    for (const c of activeCommitments) {
      if (
        c.created_at.slice(0, 10) <= iso &&
        (c.scheduled_days ?? []).includes(dow)
      ) {
        scheduled30dTotal += 1;
        if (isCompletedStatus(logByKey.get(`${c.id}:${iso}`)?.status)) {
          completed30dTotal += 1;
        }
      }
    }
  }

  // Weekly trend over last 4 weeks (sessions + XP)
  const weeklyTrend = [3, 2, 1, 0].map((weeksAgo) => {
    const endOffset = -(weeksAgo * 7);
    const startOffset = endOffset - 6;
    let completed = 0;
    let xp = 0;
    for (let offset = startOffset; offset <= endOffset; offset += 1) {
      const iso = shiftIsoDate(todayIso, offset);
      xp += summaryByDate.get(iso)?.xp_earned ?? 0;
      for (const c of commitments) {
        if (isCompletedStatus(logByKey.get(`${c.id}:${iso}`)?.status)) {
          completed += 1;
        }
      }
    }
    return {
      label:
        weeksAgo === 0
          ? "This wk"
          : weeksAgo === 1
            ? "Last wk"
            : `${weeksAgo}w ago`,
      completed,
      xp,
    };
  });

  // Per-activity analytics breakdown
  const activityBreakdown = commitments.map((c) => {
    const cLogs = logs.filter((l) => l.commitment_id === c.id);
    const cCompleted = cLogs.filter((l) => isCompletedStatus(l.status));

    const totalMinutes = cLogs.reduce(
      (sum, l) => sum + (l.duration_minutes ?? 0),
      0
    );
    const durationCount = cLogs.filter(
      (l) => l.duration_minutes !== null && l.duration_minutes > 0
    ).length;

    const totalAmount = cLogs.reduce((sum, l) => sum + (l.amount ?? 0), 0);
    const amountCount = cLogs.filter(
      (l) => l.amount !== null && l.amount > 0
    ).length;

    let scheduled30d = 0;
    let completed30d = 0;
    for (let offset = -29; offset <= 0; offset += 1) {
      const iso = shiftIsoDate(todayIso, offset);
      const dow = dayOfWeekForIsoDate(iso);
      if (
        c.created_at.slice(0, 10) <= iso &&
        (c.scheduled_days ?? []).includes(dow)
      ) {
        scheduled30d += 1;
        if (isCompletedStatus(logByKey.get(`${c.id}:${iso}`)?.status)) {
          completed30d += 1;
        }
      }
    }

    let activityStreak = 0;
    for (let offset = 0; offset >= -59; offset -= 1) {
      const iso = shiftIsoDate(todayIso, offset);
      if (iso < c.created_at.slice(0, 10)) break;
      const dow = dayOfWeekForIsoDate(iso);
      const isScheduled = (c.scheduled_days ?? []).includes(dow);
      const done = isCompletedStatus(logByKey.get(`${c.id}:${iso}`)?.status);
      if (!isScheduled) {
        if (done) activityStreak += 1;
        continue;
      }
      if (offset === 0 && !done) continue;
      if (done) {
        activityStreak += 1;
      } else {
        break;
      }
    }

    return {
      id: c.id,
      activityType: c.activity_type,
      title: c.title || defaultTitleForType(c.activity_type),
      tier: c.tier,
      active: c.active,
      trackingMethod: c.tracking_method || "duration",
      dailyTarget: c.daily_target,
      targetUnit: c.target_unit,
      totalCompletedDays: cCompleted.length,
      currentStreak: activityStreak,
      scheduled30d,
      completed30d,
      consistency30d:
        scheduled30d > 0 ? Math.min(1, completed30d / scheduled30d) : 0,
      totalMinutes,
      avgMinutes:
        durationCount > 0 ? Math.round(totalMinutes / durationCount) : 0,
      totalAmount: Math.round(totalAmount * 100) / 100,
      avgAmount:
        amountCount > 0
          ? Math.round((totalAmount / amountCount) * 10) / 10
          : 0,
    };
  });

  return NextResponse.json(
    {
      authenticated: true,
      todayIso,
      overview: {
        currentStreak: streak?.current_streak ?? 0,
        bestStreak: streak?.longest_streak ?? 0,
        totalXp: streak?.total_xp ?? 0,
        streakState: streak?.streak_state ?? "ACTIVE",
        totalSessionsCompleted: completedLogs.length,
        totalActiveDays: uniqueActiveDays.size,
        totalActiveMinutes,
        consistency30d:
          scheduled30dTotal > 0
            ? Math.min(1, completed30dTotal / scheduled30dTotal)
            : 0,
        activeActivitiesCount: activeCommitments.length,
      },
      heatmap28d,
      weeklyTrend,
      activityBreakdown,
    },
    { headers: { "Cache-Control": "no-store, private" } }
  );
}

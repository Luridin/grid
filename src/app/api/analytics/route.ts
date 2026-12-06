import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { defaultTitleForType } from "@/lib/activities";
import {
  computeOverallDailyCounter,
  dayOfWeekForIsoDate,
  isCompletedStatus,
  shiftIsoDate,
  type ActivityLogRecord,
  type CommitmentRecord,
} from "@/lib/habit-metrics";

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

  const [{ data: rawCommitments }, { data: rawLogs }] = await Promise.all([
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
  ]);

  const commitments: CommitmentRecord[] = (rawCommitments ?? []).map((c) => {
    const rec = c as CommitmentRecord;
    return {
      ...rec,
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
    amount: l.amount !== null && l.amount !== undefined ? Number(l.amount) : null,
  }));

  const completedLogs = logs.filter((l) => isCompletedStatus(l.status));
  const uniqueActiveDays = new Set(completedLogs.map((l) => l.local_date));
  const totalActiveMinutes = logs.reduce(
    (sum, l) => sum + (l.duration_minutes ?? 0),
    0
  );

  const dailyCounter = computeOverallDailyCounter(commitments, logs, todayIso);

  const logByKey = new Map<string, ActivityLogRecord>();
  for (const l of logs) {
    logByKey.set(`${l.commitment_id}:${l.local_date}`, l);
  }

  // 28-day heatmap (oldest -> newest)
  const heatmap28d = [];
  const activeCommitments = commitments.filter((c) => c.active);
  for (let offset = -27; offset <= 0; offset += 1) {
    const iso = shiftIsoDate(todayIso, offset);
    const dow = dayOfWeekForIsoDate(iso);
    const due = activeCommitments.filter(
      (c) =>
        c.created_at.slice(0, 10) <= iso &&
        (c.scheduled_days ?? []).includes(dow)
    );
    let completedDue = 0;
    for (const c of due) {
      if (isCompletedStatus(logByKey.get(`${c.id}:${iso}`)?.status)) {
        completedDue += 1;
      }
    }
    let anyCompleted = 0;
    for (const c of commitments) {
      if (isCompletedStatus(logByKey.get(`${c.id}:${iso}`)?.status)) {
        anyCompleted += 1;
      }
    }

    const ratio =
      due.length > 0 ? completedDue / due.length : anyCompleted > 0 ? 1 : 0;
    const status =
      due.length === 0
        ? anyCompleted > 0
          ? "complete"
          : "rest"
        : completedDue === due.length
          ? "complete"
          : completedDue > 0
            ? "partial"
            : iso === todayIso
              ? "pending"
              : "missed";

    heatmap28d.push({
      date: iso,
      dow,
      dueCount: due.length,
      completedCount: Math.max(completedDue, anyCompleted),
      ratio,
      status,
    });
  }

  // 30-day overall consistency across active commitments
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

  // Weekly trend over last 4 weeks
  const weeklyTrend = [3, 2, 1, 0].map((weeksAgo) => {
    const endOffset = -(weeksAgo * 7);
    const startOffset = endOffset - 6;
    let completed = 0;
    let scheduled = 0;
    for (let offset = startOffset; offset <= endOffset; offset += 1) {
      const iso = shiftIsoDate(todayIso, offset);
      const dow = dayOfWeekForIsoDate(iso);
      for (const c of commitments) {
        if (isCompletedStatus(logByKey.get(`${c.id}:${iso}`)?.status)) {
          completed += 1;
        }
        if (
          c.active &&
          c.created_at.slice(0, 10) <= iso &&
          (c.scheduled_days ?? []).includes(dow)
        ) {
          scheduled += 1;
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
      scheduled,
      rate: scheduled > 0 ? Math.min(1, completed / scheduled) : 0,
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

    // Per-activity rest-day-safe streak
    let streak = 0;
    for (let offset = 0; offset >= -59; offset -= 1) {
      const iso = shiftIsoDate(todayIso, offset);
      if (iso < c.created_at.slice(0, 10)) break;
      const dow = dayOfWeekForIsoDate(iso);
      const isScheduled = (c.scheduled_days ?? []).includes(dow);
      const done = isCompletedStatus(logByKey.get(`${c.id}:${iso}`)?.status);
      if (!isScheduled) {
        if (done) streak += 1;
        continue;
      }
      if (offset === 0 && !done) continue;
      if (done) {
        streak += 1;
      } else {
        break;
      }
    }

    return {
      id: c.id,
      activityType: c.activity_type,
      title: c.title || defaultTitleForType(c.activity_type),
      active: c.active,
      trackingMethod: c.tracking_method || "duration",
      dailyTarget: c.daily_target,
      targetUnit: c.target_unit,
      totalCompletedDays: cCompleted.length,
      currentStreak: streak,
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
        currentStreak: dailyCounter.currentStreak,
        bestStreak: dailyCounter.bestStreak,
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

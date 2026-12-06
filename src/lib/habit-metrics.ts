export type CommitmentRecord = {
  id: string;
  activity_type: string;
  title?: string | null;
  tracking_method?: string | null;
  scheduled_days: number[];
  daily_target: number | null;
  target_unit: string | null;
  step_increment?: number | null;
  active: boolean;
  created_at: string;
};

export type ActivityLogRecord = {
  id: string;
  commitment_id: string;
  local_date: string; // YYYY-MM-DD
  status: string;
  originally_missed: boolean;
  duration_minutes: number | null;
  amount: number | null;
  notes: string | null;
  logged_at?: string;
  updated_at?: string;
};

export function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

export function dayOfWeekForIsoDate(isoDate: string): number {
  const [y, m, d] = isoDate.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0=Sun..6=Sat
}

export function isCompletedStatus(status: string | undefined): boolean {
  return status === "completed" || status === "recovered";
}

/**
 * Computes rest-day-safe daily streak across all active commitments:
 * - A day counts as complete if every active commitment scheduled on that weekday
 *   (and created on or before that day) has a completed/recovered log.
 * - Rest days (no scheduled commitments due) do not break the streak.
 * - If today isn't completed yet, the streak stays alive based on yesterday.
 */
export function computeOverallDailyCounter(
  commitments: CommitmentRecord[],
  logs: ActivityLogRecord[],
  todayIso: string
) {
  const activeCommitments = commitments.filter((c) => c.active);
  const logLookup = new Map<string, ActivityLogRecord>();
  for (const l of logs) {
    logLookup.set(`${l.commitment_id}:${l.local_date}`, l);
  }

  function evaluateDay(iso: string) {
    const dow = dayOfWeekForIsoDate(iso);
    const due = activeCommitments.filter((c) => {
      const createdDate = c.created_at.slice(0, 10);
      return createdDate <= iso && (c.scheduled_days ?? []).includes(dow);
    });

    let completedDue = 0;
    for (const c of due) {
      const log = logLookup.get(`${c.id}:${iso}`);
      if (isCompletedStatus(log?.status)) completedDue += 1;
    }

    // Also count any bonus completions logged on non-scheduled days
    let totalCompleted = 0;
    for (const c of activeCommitments) {
      const log = logLookup.get(`${c.id}:${iso}`);
      if (isCompletedStatus(log?.status)) totalCompleted += 1;
    }

    const isRest = due.length === 0;
    const allDueComplete = !isRest && completedDue === due.length;

    return {
      iso,
      dow,
      dueCount: due.length,
      completedDueCount: completedDue,
      totalCompletedCount: totalCompleted,
      isRest,
      allDueComplete,
    };
  }

  const todayStats = evaluateDay(todayIso);

  // Build 60-day history (oldest -> newest) for current & best streak
  const windowDays = 60;
  const days = [];
  for (let offset = -(windowDays - 1); offset <= 0; offset += 1) {
    days.push(evaluateDay(shiftIsoDate(todayIso, offset)));
  }

  // Best streak over the window
  let bestStreak = 0;
  let running = 0;
  for (const d of days) {
    if (d.isRest) continue;
    if (d.allDueComplete) {
      running += 1;
      if (running > bestStreak) bestStreak = running;
    } else {
      running = 0;
    }
  }

  // Current streak walking backward from today (today incomplete doesn't break yesterday's streak)
  let currentStreak = 0;
  for (let i = days.length - 1; i >= 0; i -= 1) {
    const d = days[i];
    if (d.isRest) continue;
    if (i === days.length - 1 && !d.allDueComplete) {
      // Today still in progress — check yesterday onward
      continue;
    }
    if (d.allDueComplete) {
      currentStreak += 1;
    } else {
      break;
    }
  }

  const last7Days = days.slice(-7).map((d) => ({
    date: d.iso,
    dow: d.dow,
    dueCount: d.dueCount,
    completedCount: d.completedDueCount,
    status: d.isRest
      ? ("rest" as const)
      : d.allDueComplete
        ? ("complete" as const)
        : d.completedDueCount > 0
          ? ("partial" as const)
          : d.iso === todayIso
            ? ("pending" as const)
            : ("missed" as const),
  }));

  return {
    todayDueCount: todayStats.dueCount,
    todayCompletedDueCount: todayStats.completedDueCount,
    todayTotalCompletedCount: todayStats.totalCompletedCount,
    currentStreak,
    bestStreak: Math.max(bestStreak, currentStreak),
    last7Days,
  };
}

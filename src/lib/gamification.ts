import type { SupabaseClient } from "@supabase/supabase-js";
import {
  STREAK_MILESTONES,
  XP_PER_BONUS,
  XP_PER_CORE,
  XP_PERFECT_DAY_BONUS,
  computeRecoveryPriceInr,
  defaultTitleForType,
  getIsoWeekKey,
  type ActivityTier,
  type TrackingMethod,
} from "@/lib/activities";
import {
  dayOfWeekForIsoDate,
  isCompletedStatus,
  shiftIsoDate,
} from "@/lib/habit-metrics";

export type PendingChangePayload = {
  effective_date: string; // YYYY-MM-DD (T+1)
  active?: boolean;
  tier?: ActivityTier;
  daily_target?: number | null;
  scheduled_days?: number[];
};

export type CommitmentRow = {
  id: string;
  user_id: string;
  activity_type: string;
  title: string;
  tracking_method: TrackingMethod;
  tier: ActivityTier;
  scheduled_days: number[];
  daily_target: number | null;
  target_unit: string | null;
  step_increment: number;
  effective_from_date: string | null;
  pending_changes: PendingChangePayload | null;
  active: boolean;
  created_at: string;
};

export type DailySummaryStatus =
  | "PENDING"
  | "COMPLETED"
  | "REST_DAY"
  | "MISSED"
  | "RECOVERED";

export type DailySummaryRow = {
  id: string;
  user_id: string;
  local_date: string;
  required_core_count: number;
  completed_core_count: number;
  completed_bonus_count: number;
  locked_core_ids: string[];
  locked_targets: Record<string, number>;
  status: DailySummaryStatus;
  xp_earned: number;
  streak_count_snapshot: number;
  completed_at_utc: string | null;
  recovered_at_utc: string | null;
};

export type UserStreakRow = {
  user_id: string;
  current_streak: number;
  longest_streak: number;
  total_xp: number;
  today_status: "PENDING" | "COMPLETED" | "REST_DAY" | "RECOVERY_WINDOW";
  last_completed_date: string | null;
  streak_state: "ACTIVE" | "FROZEN_AT_RISK" | "RESET";
  at_risk_date: string | null;
  recovery_window_expires_at_utc: string | null;
  last_reschedule_week: string | null;
  last_forgot_override_month: string | null;
};

export type ActivityLogRow = {
  id: string;
  commitment_id: string;
  local_date: string;
  status: string;
  originally_missed: boolean;
  duration_minutes: number | null;
  amount: number | null;
  notes: string | null;
};

export function normalizeCommitment(raw: Record<string, unknown>): CommitmentRow {
  const activityType = String(raw.activity_type ?? "custom");
  const trackingMethod = (raw.tracking_method ??
    (activityType === "water"
      ? "quantity"
      : activityType === "step_counter"
        ? "counter"
        : activityType === "resistance_training"
          ? "checkbox"
          : "duration")) as TrackingMethod;

  return {
    id: String(raw.id),
    user_id: String(raw.user_id),
    activity_type: activityType,
    title: String(raw.title || defaultTitleForType(activityType)),
    tracking_method: trackingMethod,
    tier: raw.tier === "BONUS" ? "BONUS" : "CORE",
    scheduled_days: Array.isArray(raw.scheduled_days)
      ? (raw.scheduled_days as number[])
      : [1, 3, 5],
    daily_target:
      raw.daily_target !== null && raw.daily_target !== undefined
        ? Number(raw.daily_target)
        : null,
    target_unit: raw.target_unit ? String(raw.target_unit) : null,
    step_increment:
      raw.step_increment !== null && raw.step_increment !== undefined
        ? Number(raw.step_increment)
        : activityType === "water"
          ? 250
          : activityType === "step_counter"
            ? 1000
            : 1,
    effective_from_date: raw.effective_from_date
      ? String(raw.effective_from_date)
      : null,
    pending_changes: (raw.pending_changes as PendingChangePayload | null) ?? null,
    active: Boolean(raw.active),
    created_at: String(raw.created_at),
  };
}

export function isLogMeetingTarget(
  commitment: CommitmentRow | undefined,
  log: ActivityLogRow | undefined,
  lockedTarget?: number
): boolean {
  if (!log) return false;
  if (!isCompletedStatus(log.status)) return false;

  if (!commitment || commitment.tracking_method === "checkbox") {
    return true;
  }

  const requiredTarget =
    lockedTarget !== undefined && lockedTarget > 0
      ? lockedTarget
      : commitment.daily_target ?? 0;

  if (requiredTarget <= 0) return true;

  if (commitment.tracking_method === "duration") {
    // Allow binary-logged sessions if duration wasn't provided, or check target if provided
    if (log.duration_minutes === null) return true;
    return log.duration_minutes >= requiredTarget;
  }

  if (log.amount === null) return true;
  return log.amount >= requiredTarget;
}

/**
 * Materializes any T+1 pending changes whose effective_date <= localDate.
 */
export async function materializePendingChanges(
  supabase: SupabaseClient,
  userId: string,
  localDate: string
) {
  const { data: rows } = await supabase
    .from("commitments")
    .select("id, pending_changes")
    .eq("user_id", userId)
    .not("pending_changes", "is", null);

  for (const row of rows ?? []) {
    const pending = row.pending_changes as PendingChangePayload | null;
    if (!pending?.effective_date || pending.effective_date > localDate) {
      continue;
    }

    const updates: Record<string, unknown> = {
      pending_changes: null,
      updated_at: new Date().toISOString(),
    };
    if (typeof pending.active === "boolean") updates.active = pending.active;
    if (pending.tier) updates.tier = pending.tier;
    if (pending.daily_target !== undefined)
      updates.daily_target = pending.daily_target;
    if (pending.scheduled_days) updates.scheduled_days = pending.scheduled_days;

    await supabase
      .from("commitments")
      .update(updates)
      .eq("id", row.id)
      .eq("user_id", userId);
  }
}

export type ReconcileResult = {
  commitments: CommitmentRow[];
  todaySummary: DailySummaryRow;
  yesterdaySummary: DailySummaryRow | null;
  streak: UserStreakRow;
  graceWindowOpenForYesterday: boolean;
  canRescheduleStrengthThisWeek: boolean;
  canUseMonthlyForgotOverride: boolean;
  recoveryPriceInr: number;
  justCompletedDay: boolean;
  milestoneHit: number | null;
  recentSummaries: DailySummaryRow[];
  todayLogsByCommitment: Record<string, ActivityLogRow>;
  yesterdayLogsByCommitment: Record<string, ActivityLogRow>;
};

/**
 * Authoritative Daily Counter State Machine:
 * - Materializes T+1 pending changes
 * - Enforces 2-hour grace window (00:00 - 02:00 local time) for yesterday
 * - Snapshots & locks today's CORE checklist + targets (T+1 Lock)
 * - Calculates XP idempotently (+10 Core, +5 Bonus, +25 Perfect Day)
 * - Advances streak instantaneously and idempotently (never double-counts)
 */
export async function reconcileDailyState(
  supabase: SupabaseClient,
  userId: string,
  localDate: string,
  localHour: number,
  targetEvalDate?: string
): Promise<ReconcileResult> {
  await materializePendingChanges(supabase, userId, localDate);

  const yesterdayIso = shiftIsoDate(localDate, -1);
  const graceWindowOpenForYesterday = localHour >= 0 && localHour < 2;

  // 1. Load commitments (and seed default Strength Training if brand-new user has zero)
  let { data: rawCommitments } = await supabase
    .from("commitments")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: true });

  if (!rawCommitments || rawCommitments.length === 0) {
    const { data: created } = await supabase
      .from("commitments")
      .insert({
        user_id: userId,
        activity_type: "resistance_training",
        title: "Strength Training",
        tracking_method: "checkbox",
        tier: "CORE",
        scheduled_days: [1, 3, 5],
        daily_target: 1,
        target_unit: "session",
        step_increment: 1,
        active: true,
      })
      .select("*")
      .single();
    rawCommitments = created ? [created] : [];
  }

  const allCommitments = rawCommitments.map((r) =>
    normalizeCommitment(r as Record<string, unknown>)
  );
  const activeCommitments = allCommitments.filter((c) => c.active);
  const commitmentById = new Map(allCommitments.map((c) => [c.id, c]));

  // 2. Load or initialize user_streaks
  let { data: streakRow } = await supabase
    .from("user_streaks")
    .select("*")
    .eq("user_id", userId)
    .maybeSingle();

  if (!streakRow) {
    const { data: inserted } = await supabase
      .from("user_streaks")
      .insert({
        user_id: userId,
        current_streak: 0,
        longest_streak: 0,
        total_xp: 0,
        streak_state: "ACTIVE",
      })
      .select("*")
      .single();
    streakRow = inserted;
  }

  const streak: UserStreakRow = (streakRow as UserStreakRow) ?? {
    user_id: userId,
    current_streak: 0,
    longest_streak: 0,
    total_xp: 0,
    today_status: "PENDING",
    last_completed_date: null,
    streak_state: "ACTIVE",
    at_risk_date: null,
    recovery_window_expires_at_utc: null,
    last_reschedule_week: null,
    last_forgot_override_month: null,
  };

  // 3. Load recent summaries & logs (last 60 days)
  const windowStart = shiftIsoDate(localDate, -60);
  const [{ data: rawSummaries }, { data: rawLogs }] = await Promise.all([
    supabase
      .from("daily_summaries")
      .select("*")
      .eq("user_id", userId)
      .gte("local_date", windowStart)
      .order("local_date", { ascending: false }),
    supabase
      .from("activity_logs")
      .select(
        "id, commitment_id, local_date, status, originally_missed, duration_minutes, amount, notes"
      )
      .eq("user_id", userId)
      .gte("local_date", windowStart),
  ]);

  const summaries = (rawSummaries ?? []) as DailySummaryRow[];
  const summaryByDate = new Map(summaries.map((s) => [s.local_date, s]));
  const logs: ActivityLogRow[] = (rawLogs ?? []).map((l) => ({
    ...l,
    amount:
      l.amount !== null && l.amount !== undefined ? Number(l.amount) : null,
  }));

  const logsByDate = new Map<string, Map<string, ActivityLogRow>>();
  for (const log of logs) {
    const dayMap = logsByDate.get(log.local_date) ?? new Map();
    dayMap.set(log.commitment_id, log);
    logsByDate.set(log.local_date, dayMap);
  }

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  let streakDirty = false;

  // 4. Expire recovery window if 24h passed
  if (
    streak.streak_state === "FROZEN_AT_RISK" &&
    streak.recovery_window_expires_at_utc &&
    new Date(streak.recovery_window_expires_at_utc).getTime() <= nowMs
  ) {
    streak.current_streak = 0;
    streak.streak_state = "RESET";
    streak.at_risk_date = null;
    streak.recovery_window_expires_at_utc = null;
    streakDirty = true;
  }

  // 5. Finalize older PENDING days (and yesterday once localHour >= 2)
  for (const s of summaries) {
    if (s.status !== "PENDING") continue;
    if (s.local_date >= localDate) continue;
    if (s.local_date === yesterdayIso && graceWindowOpenForYesterday) continue;

    // Transition stale PENDING -> MISSED
    await supabase
      .from("daily_summaries")
      .update({ status: "MISSED", updated_at: nowIso })
      .eq("id", s.id);
    s.status = "MISSED";

    if (s.local_date === yesterdayIso && streak.current_streak > 0) {
      streak.streak_state = "FROZEN_AT_RISK";
      streak.at_risk_date = yesterdayIso;
      streak.recovery_window_expires_at_utc = new Date(
        nowMs + 24 * 60 * 60 * 1000
      ).toISOString();
      streakDirty = true;
    } else if (s.local_date < yesterdayIso && streak.current_streak > 0) {
      // Missed a day older than yesterday without recovery -> reset streak
      streak.current_streak = 0;
      streak.streak_state = "RESET";
      streak.at_risk_date = null;
      streak.recovery_window_expires_at_utc = null;
      streakDirty = true;
    }
  }

  // Helper to evaluate (or initialize T+1 locked snapshot for) a given date
  async function evaluateDate(
    evalDate: string
  ): Promise<{ summary: DailySummaryRow; justCompleted: boolean }> {
    const existing = summaryByDate.get(evalDate);
    const dow = dayOfWeekForIsoDate(evalDate);
    const dayLogs = logsByDate.get(evalDate) ?? new Map<string, ActivityLogRow>();

    let lockedCoreIds: string[];
    let lockedTargets: Record<string, number>;

    if (existing) {
      lockedCoreIds = existing.locked_core_ids ?? [];
      lockedTargets = existing.locked_targets ?? {};

      // If user added a brand-new CORE activity explicitly included for today (`effective_from_date === evalDate`), include it
      for (const c of activeCommitments) {
        if (
          c.tier === "CORE" &&
          (c.scheduled_days ?? []).includes(dow) &&
          c.effective_from_date === evalDate &&
          !lockedCoreIds.includes(c.id)
        ) {
          lockedCoreIds = [...lockedCoreIds, c.id];
          if (c.daily_target && c.daily_target > 0) {
            lockedTargets = { ...lockedTargets, [c.id]: c.daily_target };
          }
        }
      }
    } else {
      // Snapshot today's due CORE commitments at start of day (T+1 Lock)
      const dueCore = activeCommitments.filter((c) => {
        if (c.tier !== "CORE") return false;
        if (c.effective_from_date && c.effective_from_date > evalDate) {
          return false;
        }
        return (c.scheduled_days ?? []).includes(dow);
      });
      lockedCoreIds = dueCore.map((c) => c.id);
      lockedTargets = {};
      for (const c of dueCore) {
        if (c.daily_target && c.daily_target > 0) {
          lockedTargets[c.id] = c.daily_target;
        }
      }
    }

    const requiredCoreCount = lockedCoreIds.length;
    let completedCoreCount = 0;
    for (const cid of lockedCoreIds) {
      const comm = commitmentById.get(cid);
      const log = dayLogs.get(cid);
      if (isLogMeetingTarget(comm, log, lockedTargets[cid])) {
        completedCoreCount += 1;
      }
    }

    // Bonus / extra completed activities
    const lockedSet = new Set(lockedCoreIds);
    let completedBonusCount = 0;
    for (const [cid, log] of dayLogs.entries()) {
      if (lockedSet.has(cid)) continue;
      const comm = commitmentById.get(cid);
      if (isLogMeetingTarget(comm, log)) {
        completedBonusCount += 1;
      }
    }

    const isPerfectDay =
      requiredCoreCount > 0 && completedCoreCount >= requiredCoreCount;

    const xpEarned =
      completedCoreCount * XP_PER_CORE +
      completedBonusCount * XP_PER_BONUS +
      (isPerfectDay ? XP_PERFECT_DAY_BONUS : 0);

    let nextStatus: DailySummaryStatus = existing?.status ?? "PENDING";
    let completedAtUtc = existing?.completed_at_utc ?? null;
    let justCompleted = false;
    let justReverted = false;

    // Never overwrite RECOVERED (Honest History invariant!)
    if (nextStatus !== "RECOVERED") {
      if (requiredCoreCount === 0) {
        if (existing?.status === "COMPLETED") {
          justReverted = true;
        }
        nextStatus = "REST_DAY";
      } else if (isPerfectDay) {
        if (existing?.status !== "COMPLETED") {
          justCompleted = true;
          completedAtUtc = nowIso;
        }
        nextStatus = "COMPLETED";
      } else if (nextStatus !== "MISSED") {
        if (existing?.status === "COMPLETED") {
          justReverted = true;
          completedAtUtc = null;
        }
        nextStatus = "PENDING";
      }
    }

    // Instant, idempotent streak advancement (never increments twice for same date)
    let streakSnapshot = existing?.streak_count_snapshot ?? streak.current_streak;
    if (justCompleted && streak.last_completed_date !== evalDate) {
      streak.current_streak += 1;
      if (streak.current_streak > streak.longest_streak) {
        streak.longest_streak = streak.current_streak;
      }
      streak.last_completed_date = evalDate;
      streak.streak_state = "ACTIVE";
      if (streak.at_risk_date === evalDate) {
        streak.at_risk_date = null;
        streak.recovery_window_expires_at_utc = null;
      }
      streakSnapshot = streak.current_streak;
      streakDirty = true;
    }

    // Spec §7 Undo / Edit Accuracy: if a member unchecks a habit after completing today,
    // immediately revert the streak increment across all connected clients.
    if (justReverted && streak.last_completed_date === evalDate) {
      streak.current_streak = Math.max(0, streak.current_streak - 1);
      const prevCompleted = Array.from(summaryByDate.values())
        .filter(
          (s) =>
            s.local_date < evalDate &&
            (s.status === "COMPLETED" || s.status === "RECOVERED")
        )
        .sort((a, b) => b.local_date.localeCompare(a.local_date))[0];
      streak.last_completed_date = prevCompleted?.local_date ?? null;
      streakSnapshot = streak.current_streak;
      streakDirty = true;
    }

    const { data: upserted } = await supabase
      .from("daily_summaries")
      .upsert(
        {
          user_id: userId,
          local_date: evalDate,
          required_core_count: requiredCoreCount,
          completed_core_count: completedCoreCount,
          completed_bonus_count: completedBonusCount,
          locked_core_ids: lockedCoreIds,
          locked_targets: lockedTargets,
          status: nextStatus,
          xp_earned: xpEarned,
          streak_count_snapshot: streakSnapshot,
          completed_at_utc: completedAtUtc,
          updated_at: nowIso,
        },
        { onConflict: "user_id,local_date" }
      )
      .select("*")
      .single();

    const finalSummary: DailySummaryRow = (upserted as DailySummaryRow) ?? {
      id: existing?.id ?? "",
      user_id: userId,
      local_date: evalDate,
      required_core_count: requiredCoreCount,
      completed_core_count: completedCoreCount,
      completed_bonus_count: completedBonusCount,
      locked_core_ids: lockedCoreIds,
      locked_targets: lockedTargets,
      status: nextStatus,
      xp_earned: xpEarned,
      streak_count_snapshot: streakSnapshot,
      completed_at_utc: completedAtUtc,
      recovered_at_utc: existing?.recovered_at_utc ?? null,
    };

    summaryByDate.set(evalDate, finalSummary);
    return { summary: finalSummary, justCompleted };
  }

  let justCompletedDay = false;
  let yesterdaySummary = summaryByDate.get(yesterdayIso) ?? null;

  // If logging for yesterday during the 2-hour grace window, evaluate yesterday first
  if (
    targetEvalDate === yesterdayIso &&
    graceWindowOpenForYesterday &&
    (!yesterdaySummary || yesterdaySummary.status === "PENDING")
  ) {
    const res = await evaluateDate(yesterdayIso);
    yesterdaySummary = res.summary;
    if (res.justCompleted) justCompletedDay = true;
  }

  const todayRes = await evaluateDate(localDate);
  if (todayRes.justCompleted) justCompletedDay = true;

  // Keep user_streaks.today_status in sync as the Single Source of Truth for live badges
  const computedTodayStatus: UserStreakRow["today_status"] =
    streak.streak_state === "FROZEN_AT_RISK"
      ? "RECOVERY_WINDOW"
      : todayRes.summary.status === "COMPLETED"
        ? "COMPLETED"
        : todayRes.summary.status === "REST_DAY"
          ? "REST_DAY"
          : "PENDING";

  if (streak.today_status !== computedTodayStatus) {
    streak.today_status = computedTodayStatus;
    streakDirty = true;
  }

  // Recompute total XP idempotently from daily_summaries
  const { data: xpRows } = await supabase
    .from("daily_summaries")
    .select("xp_earned")
    .eq("user_id", userId);
  const recomputedTotalXp = (xpRows ?? []).reduce(
    (sum, r) => sum + (Number(r.xp_earned) || 0),
    0
  );
  if (recomputedTotalXp !== streak.total_xp) {
    streak.total_xp = recomputedTotalXp;
    streakDirty = true;
  }

  if (streakDirty) {
    await supabase
      .from("user_streaks")
      .upsert(
        {
          user_id: userId,
          current_streak: streak.current_streak,
          longest_streak: streak.longest_streak,
          total_xp: streak.total_xp,
          today_status: streak.today_status,
          last_completed_date: streak.last_completed_date,
          streak_state: streak.streak_state,
          at_risk_date: streak.at_risk_date,
          recovery_window_expires_at_utc: streak.recovery_window_expires_at_utc,
          last_reschedule_week: streak.last_reschedule_week,
          last_forgot_override_month: streak.last_forgot_override_month,
          updated_at: nowIso,
        },
        { onConflict: "user_id" }
      );
  }

  const milestoneHit =
    justCompletedDay &&
    (STREAK_MILESTONES as readonly number[]).includes(streak.current_streak)
      ? streak.current_streak
      : null;

  const currentWeek = getIsoWeekKey(localDate);
  const currentMonth = localDate.slice(0, 7);

  const todayLogsByCommitment: Record<string, ActivityLogRow> = {};
  for (const [k, v] of (logsByDate.get(localDate) ?? new Map()).entries()) {
    todayLogsByCommitment[k] = v;
  }

  const yesterdayLogsByCommitment: Record<string, ActivityLogRow> = {};
  for (const [k, v] of (logsByDate.get(yesterdayIso) ?? new Map()).entries()) {
    yesterdayLogsByCommitment[k] = v;
  }

  const recentSummaries = Array.from(summaryByDate.values()).sort((a, b) =>
    b.local_date.localeCompare(a.local_date)
  );

  return {
    commitments: activeCommitments,
    todaySummary: todayRes.summary,
    yesterdaySummary,
    streak,
    graceWindowOpenForYesterday:
      graceWindowOpenForYesterday &&
      yesterdaySummary?.status === "PENDING",
    canRescheduleStrengthThisWeek: streak.last_reschedule_week !== currentWeek,
    canUseMonthlyForgotOverride:
      streak.last_forgot_override_month !== currentMonth,
    recoveryPriceInr: computeRecoveryPriceInr(streak.current_streak),
    justCompletedDay,
    milestoneHit,
    recentSummaries,
    todayLogsByCommitment,
    yesterdayLogsByCommitment,
  };
}

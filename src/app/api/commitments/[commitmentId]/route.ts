import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  MAX_ACTIVITY_NAME_LENGTH,
  type ActivityTier,
  type TrackingMethod,
} from "@/lib/activities";
import { dayOfWeekForIsoDate, shiftIsoDate } from "@/lib/habit-metrics";
import type { PendingChangePayload } from "@/lib/gamification";

const VALID_METHODS = new Set<TrackingMethod>([
  "checkbox",
  "duration",
  "quantity",
  "counter",
]);

type PatchCommitmentBody = {
  title?: string;
  trackingMethod?: string;
  tier?: string;
  dailyTarget?: number | null;
  targetUnit?: string | null;
  stepIncrement?: number | null;
  scheduledDays?: number[];
  localDate?: string;
};

/**
 * Enforces Grid's "T+1 Lock" Anti-Gaming Rule when an active streak is running:
 * Difficulty-reducing edits to an established CORE activity due today are deferred
 * to tomorrow (localDate + 1). If no streak is active yet (current_streak === 0)
 * or the activity was just added today, edits apply immediately so setup stays smooth.
 */
export async function PATCH(
  request: Request,
  context: { params: Promise<{ commitmentId: string }> }
) {
  const { commitmentId } = await context.params;
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: PatchCommitmentBody;
  try {
    body = (await request.json()) as PatchCommitmentBody;
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  const todayIso =
    body.localDate && /^\d{4}-\d{2}-\d{2}$/.test(body.localDate)
      ? body.localDate
      : new Date().toISOString().slice(0, 10);
  const tomorrowIso = shiftIsoDate(todayIso, 1);
  const todayDow = dayOfWeekForIsoDate(todayIso);

  const [{ data: existing }, { data: todaySummary }, { data: streakRow }] =
    await Promise.all([
      supabase
        .from("commitments")
        .select("*")
        .eq("id", commitmentId)
        .eq("user_id", user.id)
        .maybeSingle(),
      supabase
        .from("daily_summaries")
        .select("id, locked_core_ids, locked_targets")
        .eq("user_id", user.id)
        .eq("local_date", todayIso)
        .maybeSingle(),
      supabase
        .from("user_streaks")
        .select("current_streak")
        .eq("user_id", user.id)
        .maybeSingle(),
    ]);

  if (!existing) {
    return NextResponse.json({ error: "Activity not found." }, { status: 404 });
  }

  const hasActiveStreak = (streakRow?.current_streak ?? 0) > 0;
  const createdToday = String(existing.created_at).slice(0, 10) === todayIso;
  const lockedCoreIds = (todaySummary?.locked_core_ids as string[] | null) ?? [];
  const lockedTargets =
    (todaySummary?.locked_targets as Record<string, number> | null) ?? {};
  const enforceT1Lock =
    hasActiveStreak &&
    !createdToday &&
    existing.tier === "CORE" &&
    (lockedCoreIds.includes(commitmentId) ||
      (existing.scheduled_days as number[]).includes(todayDow));

  const immediateUpdates: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };
  const deferred: PendingChangePayload = {
    ...(existing.pending_changes as PendingChangePayload | null),
    effective_date: tomorrowIso,
  };
  let hasDeferredChange = false;

  if (typeof body.title === "string" && body.title.trim().length >= 2) {
    immediateUpdates.title = body.title
      .trim()
      .slice(0, MAX_ACTIVITY_NAME_LENGTH);
  }
  if (
    typeof body.trackingMethod === "string" &&
    VALID_METHODS.has(body.trackingMethod as TrackingMethod)
  ) {
    immediateUpdates.tracking_method = body.trackingMethod;
  }
  if (typeof body.targetUnit === "string" && body.targetUnit.trim()) {
    immediateUpdates.target_unit = body.targetUnit.trim().slice(0, 20);
  }
  if (
    typeof body.stepIncrement === "number" &&
    Number.isFinite(body.stepIncrement) &&
    body.stepIncrement > 0
  ) {
    immediateUpdates.step_increment = body.stepIncrement;
  }

  if (body.tier === "CORE" || body.tier === "BONUS") {
    const nextTier = body.tier as ActivityTier;
    if (enforceT1Lock && nextTier === "BONUS") {
      deferred.tier = "BONUS";
      hasDeferredChange = true;
    } else {
      immediateUpdates.tier = nextTier;
    }
  }

  if (
    typeof body.dailyTarget === "number" &&
    Number.isFinite(body.dailyTarget) &&
    body.dailyTarget > 0
  ) {
    const currentLockedTarget =
      lockedTargets[commitmentId] ?? Number(existing.daily_target ?? 0);
    if (enforceT1Lock && body.dailyTarget < currentLockedTarget) {
      deferred.daily_target = body.dailyTarget;
      hasDeferredChange = true;
    } else {
      immediateUpdates.daily_target = body.dailyTarget;
    }
  }

  if (Array.isArray(body.scheduledDays) && body.scheduledDays.length > 0) {
    const cleanedDays = Array.from(
      new Set(
        body.scheduledDays.filter(
          (d) => Number.isInteger(d) && d >= 0 && d <= 6
        )
      )
    ).sort();

    if (enforceT1Lock && !cleanedDays.includes(todayDow)) {
      deferred.scheduled_days = cleanedDays;
      hasDeferredChange = true;
    } else {
      immediateUpdates.scheduled_days = cleanedDays;
    }
  }

  if (hasDeferredChange) {
    immediateUpdates.pending_changes = deferred;
  }

  const { data: updated, error } = await supabase
    .from("commitments")
    .update(immediateUpdates)
    .eq("id", commitmentId)
    .eq("user_id", user.id)
    .select("*")
    .single();

  if (error || !updated) {
    return NextResponse.json(
      { error: error?.message || "Could not update activity." },
      { status: 400 }
    );
  }

  // Keep today's snapshot synced when immediate edit wasn't T+1 locked
  if (!enforceT1Lock && todaySummary) {
    let nextLocked = [...lockedCoreIds];
    const nextTargets = { ...lockedTargets };
    const isNowCoreDue =
      updated.tier === "CORE" &&
      (updated.scheduled_days as number[]).includes(todayDow);

    if (isNowCoreDue && !nextLocked.includes(commitmentId)) {
      nextLocked.push(commitmentId);
    } else if (!isNowCoreDue) {
      nextLocked = nextLocked.filter((id) => id !== commitmentId);
      delete nextTargets[commitmentId];
    }
    if (isNowCoreDue && updated.daily_target) {
      nextTargets[commitmentId] = Number(updated.daily_target);
    }

    await supabase
      .from("daily_summaries")
      .update({
        locked_core_ids: nextLocked,
        locked_targets: nextTargets,
        required_core_count: nextLocked.length,
        updated_at: new Date().toISOString(),
      })
      .eq("id", todaySummary.id);
  }

  return NextResponse.json({
    ok: true,
    commitment: updated,
    scheduledForTomorrow: hasDeferredChange,
    effectiveDate: hasDeferredChange ? tomorrowIso : todayIso,
    message: hasDeferredChange
      ? "T+1 Lock: Difficulty-reducing changes take effect tomorrow at 00:00 so your active streak stays honest."
      : undefined,
  });
}

/**
 * Removes an activity from Today (`active = false`, keeping past logs in Analytics).
 * - BONUS activities, newly added activities, or when streak == 0: removed immediately.
 * - Established CORE activity with an active streak: deferred to tomorrow unless `?force=1`
 *   is passed (which removes it immediately and resets the active streak honestly).
 */
export async function DELETE(
  request: Request,
  context: { params: Promise<{ commitmentId: string }> }
) {
  const { commitmentId } = await context.params;
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const dateParam = searchParams.get("date");
  const forceImmediate = searchParams.get("force") === "1";
  const todayIso =
    dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam)
      ? dateParam
      : new Date().toISOString().slice(0, 10);
  const tomorrowIso = shiftIsoDate(todayIso, 1);

  const [{ data: existing }, { data: todaySummary }, { data: streakRow }] =
    await Promise.all([
      supabase
        .from("commitments")
        .select("id, tier, created_at")
        .eq("id", commitmentId)
        .eq("user_id", user.id)
        .maybeSingle(),
      supabase
        .from("daily_summaries")
        .select("id, locked_core_ids, locked_targets, status")
        .eq("user_id", user.id)
        .eq("local_date", todayIso)
        .maybeSingle(),
      supabase
        .from("user_streaks")
        .select("current_streak")
        .eq("user_id", user.id)
        .maybeSingle(),
    ]);

  if (!existing) {
    return NextResponse.json({ error: "Activity not found." }, { status: 404 });
  }

  const hasActiveStreak = (streakRow?.current_streak ?? 0) > 0;
  const createdToday = String(existing.created_at).slice(0, 10) === todayIso;
  const lockedCoreIds = (todaySummary?.locked_core_ids as string[] | null) ?? [];
  const lockedTargets =
    (todaySummary?.locked_targets as Record<string, number> | null) ?? {};

  const shouldDeferToTomorrow =
    !forceImmediate &&
    hasActiveStreak &&
    !createdToday &&
    existing.tier === "CORE" &&
    lockedCoreIds.includes(commitmentId) &&
    todaySummary?.status !== "COMPLETED";

  const nowIso = new Date().toISOString();

  if (shouldDeferToTomorrow) {
    const pending: PendingChangePayload = {
      effective_date: tomorrowIso,
      active: false,
    };
    const { error } = await supabase
      .from("commitments")
      .update({
        pending_changes: pending,
        updated_at: nowIso,
      })
      .eq("id", commitmentId)
      .eq("user_id", user.id);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({
      ok: true,
      scheduledForTomorrow: true,
      effectiveDate: tomorrowIso,
      message:
        "T+1 Lock: Scheduled for removal tomorrow to protect your streak. Use Reset Activities if you want to wipe your setup immediately.",
    });
  }

  const { error } = await supabase
    .from("commitments")
    .update({
      active: false,
      pending_changes: null,
      updated_at: nowIso,
    })
    .eq("id", commitmentId)
    .eq("user_id", user.id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  // Clean removed commitment out of today's locked snapshot
  if (todaySummary && lockedCoreIds.includes(commitmentId)) {
    const nextLocked = lockedCoreIds.filter((id) => id !== commitmentId);
    const nextTargets = { ...lockedTargets };
    delete nextTargets[commitmentId];

    await supabase
      .from("daily_summaries")
      .update({
        locked_core_ids: nextLocked,
        locked_targets: nextTargets,
        required_core_count: nextLocked.length,
        updated_at: nowIso,
      })
      .eq("id", todaySummary.id);
  }

  // If user force-removed an established CORE habit mid-streak, honestly reset active streak
  if (forceImmediate && hasActiveStreak && !createdToday && existing.tier === "CORE") {
    await supabase
      .from("user_streaks")
      .update({
        current_streak: 0,
        streak_state: "RESET",
        at_risk_date: null,
        recovery_window_expires_at_utc: null,
        updated_at: nowIso,
      })
      .eq("user_id", user.id);
  }

  return NextResponse.json({
    ok: true,
    scheduledForTomorrow: false,
    message: "Activity removed from Today.",
  });
}

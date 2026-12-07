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
 * Enforces Grid's "T+1 Lock" Anti-Gaming Rule:
 * Any modification that reduces today's CORE difficulty (disabling/demoting a CORE
 * activity due today, lowering its target_value, or removing today from schedule_days)
 * is deferred to `pending_changes` effective tomorrow (localDate + 1).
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

  const [{ data: existing }, { data: todaySummary }] = await Promise.all([
    supabase
      .from("commitments")
      .select("*")
      .eq("id", commitmentId)
      .eq("user_id", user.id)
      .maybeSingle(),
    supabase
      .from("daily_summaries")
      .select("locked_core_ids, locked_targets")
      .eq("user_id", user.id)
      .eq("local_date", todayIso)
      .maybeSingle(),
  ]);

  if (!existing) {
    return NextResponse.json({ error: "Activity not found." }, { status: 404 });
  }

  const lockedCoreIds = (todaySummary?.locked_core_ids as string[] | null) ?? [];
  const lockedTargets =
    (todaySummary?.locked_targets as Record<string, number> | null) ?? {};
  const isLockedCoreToday =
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

  // Check T+1 Lock for tier demotion (CORE -> BONUS)
  if (body.tier === "CORE" || body.tier === "BONUS") {
    const nextTier = body.tier as ActivityTier;
    if (isLockedCoreToday && nextTier === "BONUS") {
      deferred.tier = "BONUS";
      hasDeferredChange = true;
    } else {
      immediateUpdates.tier = nextTier;
    }
  }

  // Check T+1 Lock for lowering daily_target
  if (
    typeof body.dailyTarget === "number" &&
    Number.isFinite(body.dailyTarget) &&
    body.dailyTarget > 0
  ) {
    const currentLockedTarget =
      lockedTargets[commitmentId] ?? Number(existing.daily_target ?? 0);
    if (isLockedCoreToday && body.dailyTarget < currentLockedTarget) {
      deferred.daily_target = body.dailyTarget;
      hasDeferredChange = true;
    } else {
      immediateUpdates.daily_target = body.dailyTarget;
    }
  }

  // Check T+1 Lock for removing today from scheduled_days
  if (Array.isArray(body.scheduledDays) && body.scheduledDays.length > 0) {
    const cleanedDays = Array.from(
      new Set(
        body.scheduledDays.filter(
          (d) => Number.isInteger(d) && d >= 0 && d <= 6
        )
      )
    ).sort();

    if (isLockedCoreToday && !cleanedDays.includes(todayDow)) {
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

  return NextResponse.json({
    ok: true,
    commitment: updated,
    scheduledForTomorrow: hasDeferredChange,
    effectiveDate: hasDeferredChange ? tomorrowIso : todayIso,
    message: hasDeferredChange
      ? "T+1 Lock: Difficulty-reducing changes take effect tomorrow at 00:00 so today's streak stays honest."
      : undefined,
  });
}

/**
 * Archives an activity (`active = false`) while preserving analytics history.
 * If it is a CORE activity locked for today, defers removal until tomorrow (T+1 Lock).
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
  const todayIso =
    dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam)
      ? dateParam
      : new Date().toISOString().slice(0, 10);
  const tomorrowIso = shiftIsoDate(todayIso, 1);

  const [{ data: existing }, { data: todaySummary }] = await Promise.all([
    supabase
      .from("commitments")
      .select("id, tier, scheduled_days")
      .eq("id", commitmentId)
      .eq("user_id", user.id)
      .maybeSingle(),
    supabase
      .from("daily_summaries")
      .select("locked_core_ids, status")
      .eq("user_id", user.id)
      .eq("local_date", todayIso)
      .maybeSingle(),
  ]);

  if (!existing) {
    return NextResponse.json({ error: "Activity not found." }, { status: 404 });
  }

  const lockedCoreIds = (todaySummary?.locked_core_ids as string[] | null) ?? [];
  const isLockedTodayAndIncomplete =
    existing.tier === "CORE" &&
    lockedCoreIds.includes(commitmentId) &&
    todaySummary?.status !== "COMPLETED";

  if (isLockedTodayAndIncomplete) {
    const pending: PendingChangePayload = {
      effective_date: tomorrowIso,
      active: false,
    };
    const { error } = await supabase
      .from("commitments")
      .update({
        pending_changes: pending,
        updated_at: new Date().toISOString(),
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
        "T+1 Lock: Today's Core requirement stays active; this activity will be removed tomorrow.",
    });
  }

  const { error } = await supabase
    .from("commitments")
    .update({
      active: false,
      pending_changes: null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", commitmentId)
    .eq("user_id", user.id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, scheduledForTomorrow: false });
}

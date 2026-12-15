import { after, NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { reconcileDailyState } from "@/lib/gamification";
import { shiftIsoDate } from "@/lib/habit-metrics";

type LogBody = {
  commitmentId?: string;
  localDate?: string;
  currentLocalDate?: string;
  localHour?: number;
  status?: "in_progress" | "completed" | "rescheduled" | "missed" | "recovered";
  durationMinutes?: number | null;
  amount?: number | null;
  notes?: string | null;
};

export async function POST(request: Request) {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: LogBody;
  try {
    body = (await request.json()) as LogBody;
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  const targetDate = body.localDate?.trim() ?? "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(targetDate)) {
    return NextResponse.json(
      { error: "Valid localDate (YYYY-MM-DD) is required." },
      { status: 400 }
    );
  }

  const currentLocalDate =
    body.currentLocalDate && /^\d{4}-\d{2}-\d{2}$/.test(body.currentLocalDate)
      ? body.currentLocalDate
      : targetDate;
  const localHour =
    typeof body.localHour === "number" && Number.isFinite(body.localHour)
      ? body.localHour
      : 12;

  const yesterdayIso = shiftIsoDate(currentLocalDate, -1);
  if (targetDate !== currentLocalDate) {
    if (targetDate !== yesterdayIso || localHour >= 2) {
      return NextResponse.json(
        {
          error:
            "Past days are locked after the 2:00 AM local grace window. Use Streak Recovery if eligible.",
        },
        { status: 403 }
      );
    }
  }

  const requestedStatus = body.status;
  if (
    !requestedStatus ||
    !["in_progress", "completed", "rescheduled", "missed", "recovered"].includes(
      requestedStatus
    )
  ) {
    return NextResponse.json({ error: "Invalid log status." }, { status: 400 });
  }

  const commitmentId = body.commitmentId ?? "";

  // Single parallel batch for validation & locked-target lookup
  const [
    { data: commitment },
    { data: targetSummary },
    { data: existing },
    { data: profile },
  ] = await Promise.all([
    supabase
      .from("commitments")
      .select("id, daily_target, tracking_method")
      .eq("id", commitmentId)
      .eq("user_id", user.id)
      .maybeSingle(),
    supabase
      .from("daily_summaries")
      .select("locked_targets")
      .eq("user_id", user.id)
      .eq("local_date", targetDate)
      .maybeSingle(),
    supabase
      .from("activity_logs")
      .select("id, status, originally_missed")
      .eq("user_id", user.id)
      .eq("commitment_id", commitmentId)
      .eq("local_date", targetDate)
      .maybeSingle(),
    supabase
      .from("profiles")
      .select("circle_id")
      .eq("id", user.id)
      .maybeSingle(),
  ]);

  if (!commitment) {
    return NextResponse.json({ error: "Activity not found." }, { status: 404 });
  }

  const lockedTargets =
    (targetSummary?.locked_targets as Record<string, number> | null) ?? {};
  const effectiveTarget =
    lockedTargets[commitment.id] ??
    (commitment.daily_target !== null ? Number(commitment.daily_target) : null);

  const originallyMissed =
    existing?.originally_missed ||
    existing?.status === "missed" ||
    requestedStatus === "missed";

  const duration =
    typeof body.durationMinutes === "number" &&
    Number.isFinite(body.durationMinutes) &&
    body.durationMinutes > 0
      ? Math.round(body.durationMinutes)
      : null;

  const amount =
    typeof body.amount === "number" &&
    Number.isFinite(body.amount) &&
    body.amount >= 0
      ? Math.round(body.amount * 100) / 100
      : null;

  let finalStatus = requestedStatus;
  if (
    finalStatus === "in_progress" &&
    effectiveTarget !== null &&
    effectiveTarget > 0 &&
    ((amount !== null && amount >= effectiveTarget) ||
      (commitment.tracking_method === "duration" &&
        duration !== null &&
        duration >= effectiveTarget))
  ) {
    finalStatus = "completed";
  }

  const { data: saved, error } = await supabase
    .from("activity_logs")
    .upsert(
      {
        user_id: user.id,
        commitment_id: commitment.id,
        local_date: targetDate,
        status: finalStatus,
        originally_missed: originallyMissed,
        duration_minutes: duration,
        amount,
        notes: body.notes?.trim() || null,
        updated_at: new Date().toISOString(),
      },
      {
        onConflict: "user_id,commitment_id,local_date",
      }
    )
    .select(
      "id, commitment_id, local_date, status, originally_missed, duration_minutes, amount, notes, updated_at"
    )
    .single();

  if (error || !saved) {
    return NextResponse.json(
      { error: error?.message || "Could not save activity log." },
      { status: 500 }
    );
  }

  // Reconcile state in 2 parallel waves and return the full Today state so the client skips refetching
  const state = await reconcileDailyState(
    supabase,
    user.id,
    currentLocalDate,
    localHour,
    targetDate
  );

  // Write non-critical pilot telemetry asynchronously after responding
  if (finalStatus === "completed" || finalStatus === "recovered") {
    const circleId = profile?.circle_id ?? "circle_1";
    const isEdit = Boolean(existing);
    after(async () => {
      try {
        const bgSupabase = await createServerSupabaseClient();
        await bgSupabase.from("pilot_events").insert({
          user_id: user.id,
          circle_id: circleId,
          event_name: "activity_logged",
          metadata: {
            commitment_id: commitment.id,
            local_date: targetDate,
            status: finalStatus,
            is_edit: isEdit,
          },
        });
      } catch {
        // Ignore non-critical telemetry failure
      }
    });
  }

  return NextResponse.json({
    ok: true,
    log: saved,
    justCompletedDay: state.justCompletedDay,
    milestoneHit: state.milestoneHit,
    todaySummary: state.todaySummary,
    yesterdaySummary: state.yesterdaySummary,
    streak: state.streak,
    last7Days: state.last7Days,
    todayLogsByCommitment: state.todayLogsByCommitment,
    yesterdayLogsByCommitment: state.yesterdayLogsByCommitment,
    graceWindowOpenForYesterday: state.graceWindowOpenForYesterday,
    canRescheduleStrengthThisWeek: state.canRescheduleStrengthThisWeek,
    canUseMonthlyForgotOverride: state.canUseMonthlyForgotOverride,
  });
}

import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  MAX_ACTIVE_CUSTOM_ACTIVITIES,
  MAX_ACTIVITY_NAME_LENGTH,
  defaultTitleForType,
  type ActivityTier,
  type ActivityType,
  type TrackingMethod,
} from "@/lib/activities";
import { shiftIsoDate } from "@/lib/habit-metrics";

const VALID_TYPES = new Set<ActivityType>([
  "resistance_training",
  "sunlight",
  "water",
  "step_counter",
  "meditation",
  "custom",
]);

const VALID_METHODS = new Set<TrackingMethod>([
  "checkbox",
  "duration",
  "quantity",
  "counter",
]);

type CreateCommitmentBody = {
  activityType?: string;
  title?: string;
  trackingMethod?: string;
  tier?: string;
  dailyTarget?: number | null;
  targetUnit?: string | null;
  stepIncrement?: number | null;
  scheduledDays?: number[];
  localDate?: string;
  includeToday?: boolean;
};

export async function POST(request: Request) {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: CreateCommitmentBody;
  try {
    body = (await request.json()) as CreateCommitmentBody;
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  const activityType = (body.activityType ?? "custom") as ActivityType;
  if (!VALID_TYPES.has(activityType)) {
    return NextResponse.json(
      { error: "Invalid activity type." },
      { status: 400 }
    );
  }

  const trackingMethod = (body.trackingMethod ?? "checkbox") as TrackingMethod;
  if (!VALID_METHODS.has(trackingMethod)) {
    return NextResponse.json(
      { error: "Invalid tracking method." },
      { status: 400 }
    );
  }

  const tier: ActivityTier = body.tier === "BONUS" ? "BONUS" : "CORE";

  const title = (body.title?.trim() || defaultTitleForType(activityType)).slice(
    0,
    MAX_ACTIVITY_NAME_LENGTH
  );
  if (title.length < 2) {
    return NextResponse.json(
      {
        error: `Activity name must be 2–${MAX_ACTIVITY_NAME_LENGTH} characters.`,
      },
      { status: 400 }
    );
  }

  // Enforce maximum 3 active custom activities per member
  if (activityType === "custom") {
    const { count: customCount } = await supabase
      .from("commitments")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .eq("activity_type", "custom")
      .eq("active", true);

    if ((customCount ?? 0) >= MAX_ACTIVE_CUSTOM_ACTIVITIES) {
      return NextResponse.json(
        {
          error: `Maximum of ${MAX_ACTIVE_CUSTOM_ACTIVITIES} active custom activities allowed to prevent checklist fatigue.`,
        },
        { status: 400 }
      );
    }
  }

  const scheduledDays =
    Array.isArray(body.scheduledDays) && body.scheduledDays.length > 0
      ? Array.from(
          new Set(
            body.scheduledDays.filter(
              (d) => Number.isInteger(d) && d >= 0 && d <= 6
            )
          )
        ).sort()
      : [0, 1, 2, 3, 4, 5, 6];

  const dailyTarget =
    typeof body.dailyTarget === "number" &&
    Number.isFinite(body.dailyTarget) &&
    body.dailyTarget > 0
      ? body.dailyTarget
      : trackingMethod === "checkbox"
        ? 1
        : null;

  const targetUnit =
    body.targetUnit?.trim() ||
    (trackingMethod === "duration"
      ? "min"
      : trackingMethod === "counter"
        ? "steps"
        : trackingMethod === "quantity"
          ? "ml"
          : "session");

  const stepIncrement =
    typeof body.stepIncrement === "number" &&
    Number.isFinite(body.stepIncrement) &&
    body.stepIncrement > 0
      ? body.stepIncrement
      : 1;

  const todayIso =
    body.localDate && /^\d{4}-\d{2}-\d{2}$/.test(body.localDate)
      ? body.localDate
      : new Date().toISOString().slice(0, 10);

  // Spec §2.3: Adding a new CORE activity takes effect tomorrow unless user opts to include today
  const includeToday = body.includeToday !== false;
  const effectiveFromDate =
    tier === "CORE" && !includeToday ? shiftIsoDate(todayIso, 1) : todayIso;

  // Reactivate archived preset if present
  if (activityType !== "custom") {
    const { data: existingPreset } = await supabase
      .from("commitments")
      .select("id, active")
      .eq("user_id", user.id)
      .eq("activity_type", activityType)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (existingPreset) {
      if (existingPreset.active) {
        return NextResponse.json(
          { error: `${title} is already active in your Today list.` },
          { status: 409 }
        );
      }

      const { data: reactivated, error: reactivateError } = await supabase
        .from("commitments")
        .update({
          title,
          tracking_method: trackingMethod,
          tier,
          daily_target: dailyTarget,
          target_unit: targetUnit,
          step_increment: stepIncrement,
          scheduled_days: scheduledDays,
          effective_from_date: effectiveFromDate,
          pending_changes: null,
          active: true,
          updated_at: new Date().toISOString(),
        })
        .eq("id", existingPreset.id)
        .eq("user_id", user.id)
        .select("*")
        .single();

      if (reactivateError) {
        return NextResponse.json(
          { error: reactivateError.message },
          { status: 500 }
        );
      }

      return NextResponse.json(
        { ok: true, commitment: reactivated, effectiveFromDate },
        { status: 201 }
      );
    }
  }

  const { data: created, error } = await supabase
    .from("commitments")
    .insert({
      user_id: user.id,
      activity_type: activityType,
      title,
      tracking_method: trackingMethod,
      tier,
      daily_target: dailyTarget,
      target_unit: targetUnit,
      step_increment: stepIncrement,
      scheduled_days: scheduledDays,
      effective_from_date: effectiveFromDate,
      active: true,
    })
    .select("*")
    .single();

  if (error || !created) {
    const hint =
      error?.message?.includes("column") ||
      error?.message?.includes("check constraint")
        ? "Run supabase/migrations/003_gamification_engine.sql in Supabase SQL Editor first."
        : error?.message || "Could not create activity.";
    return NextResponse.json({ error: hint }, { status: 400 });
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("circle_id")
    .eq("id", user.id)
    .maybeSingle();

  await supabase.from("pilot_events").insert({
    user_id: user.id,
    circle_id: profile?.circle_id ?? "circle_1",
    event_name: "commitment_created",
    metadata: {
      commitment_id: created.id,
      activity_type: activityType,
      tracking_method: trackingMethod,
      tier,
    },
  });

  return NextResponse.json(
    { ok: true, commitment: created, effectiveFromDate },
    { status: 201 }
  );
}

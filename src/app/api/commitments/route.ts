import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  type ActivityType,
  type TrackingMethod,
  defaultTitleForType,
} from "@/lib/activities";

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
  dailyTarget?: number | null;
  targetUnit?: string | null;
  stepIncrement?: number | null;
  scheduledDays?: number[];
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

  const title =
    body.title?.trim() || defaultTitleForType(activityType);
  if (title.length < 2 || title.length > 60) {
    return NextResponse.json(
      { error: "Activity name must be between 2 and 60 characters." },
      { status: 400 }
    );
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
        ? "count"
        : trackingMethod === "quantity"
          ? "units"
          : "done");

  const stepIncrement =
    typeof body.stepIncrement === "number" &&
    Number.isFinite(body.stepIncrement) &&
    body.stepIncrement > 0
      ? body.stepIncrement
      : 1;

  // For preset activities, re-activate an archived one if it exists instead of failing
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
          { error: `${title} is already in your Today list.` },
          { status: 409 }
        );
      }
      const { data: reactivated, error: reactivateError } = await supabase
        .from("commitments")
        .update({
          title,
          tracking_method: trackingMethod,
          daily_target: dailyTarget,
          target_unit: targetUnit,
          step_increment: stepIncrement,
          scheduled_days: scheduledDays,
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
        { ok: true, commitment: reactivated },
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
      daily_target: dailyTarget,
      target_unit: targetUnit,
      step_increment: stepIncrement,
      scheduled_days: scheduledDays,
      active: true,
    })
    .select("*")
    .single();

  if (error || !created) {
    const hint =
      error?.message?.includes("column") ||
      error?.message?.includes("check constraint")
        ? "Run supabase/migrations/002_custom_activities.sql in Supabase SQL Editor first."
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
    },
  });

  return NextResponse.json({ ok: true, commitment: created }, { status: 201 });
}

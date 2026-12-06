import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { TrackingMethod } from "@/lib/activities";

const VALID_METHODS = new Set<TrackingMethod>([
  "checkbox",
  "duration",
  "quantity",
  "counter",
]);

type PatchCommitmentBody = {
  title?: string;
  trackingMethod?: string;
  dailyTarget?: number | null;
  targetUnit?: string | null;
  stepIncrement?: number | null;
  scheduledDays?: number[];
};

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

  const updates: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };

  if (typeof body.title === "string" && body.title.trim().length >= 2) {
    updates.title = body.title.trim().slice(0, 60);
  }
  if (
    typeof body.trackingMethod === "string" &&
    VALID_METHODS.has(body.trackingMethod as TrackingMethod)
  ) {
    updates.tracking_method = body.trackingMethod;
  }
  if (
    typeof body.dailyTarget === "number" &&
    Number.isFinite(body.dailyTarget) &&
    body.dailyTarget > 0
  ) {
    updates.daily_target = body.dailyTarget;
  }
  if (typeof body.targetUnit === "string" && body.targetUnit.trim()) {
    updates.target_unit = body.targetUnit.trim().slice(0, 20);
  }
  if (
    typeof body.stepIncrement === "number" &&
    Number.isFinite(body.stepIncrement) &&
    body.stepIncrement > 0
  ) {
    updates.step_increment = body.stepIncrement;
  }
  if (Array.isArray(body.scheduledDays) && body.scheduledDays.length > 0) {
    updates.scheduled_days = Array.from(
      new Set(
        body.scheduledDays.filter(
          (d) => Number.isInteger(d) && d >= 0 && d <= 6
        )
      )
    ).sort();
  }

  const { data: updated, error } = await supabase
    .from("commitments")
    .update(updates)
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

  return NextResponse.json({ ok: true, commitment: updated });
}

/**
 * Archives an activity (`active = false`) so past logs remain preserved
 * in the user's Personal Analytics profile.
 */
export async function DELETE(
  _request: Request,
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

  const { error } = await supabase
    .from("commitments")
    .update({ active: false, updated_at: new Date().toISOString() })
    .eq("id", commitmentId)
    .eq("user_id", user.id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}

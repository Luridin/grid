import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";

type LogBody = {
  commitmentId?: string;
  localDate?: string;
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

  const localDate = body.localDate?.trim() ?? "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(localDate)) {
    return NextResponse.json(
      { error: "Valid localDate (YYYY-MM-DD) is required." },
      { status: 400 }
    );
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

  let commitmentId = body.commitmentId;
  let dailyTarget: number | null = null;
  if (commitmentId) {
    const { data: commitment } = await supabase
      .from("commitments")
      .select("id, daily_target")
      .eq("id", commitmentId)
      .eq("user_id", user.id)
      .maybeSingle();
    if (!commitment) {
      return NextResponse.json(
        { error: "Activity not found." },
        { status: 404 }
      );
    }
    dailyTarget =
      commitment.daily_target !== null ? Number(commitment.daily_target) : null;
  } else {
    const { data: commitment } = await supabase
      .from("commitments")
      .select("id, daily_target")
      .eq("user_id", user.id)
      .eq("active", true)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();
    commitmentId = commitment?.id;
    dailyTarget =
      commitment?.daily_target !== null && commitment?.daily_target !== undefined
        ? Number(commitment.daily_target)
        : null;
  }

  if (!commitmentId) {
    return NextResponse.json(
      { error: "No active activity found." },
      { status: 404 }
    );
  }

  const { data: existing } = await supabase
    .from("activity_logs")
    .select("id, status, originally_missed")
    .eq("user_id", user.id)
    .eq("commitment_id", commitmentId)
    .eq("local_date", localDate)
    .maybeSingle();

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

  // Auto-upgrade incremental logs to 'completed' when daily_target is reached
  let finalStatus = requestedStatus;
  if (
    finalStatus === "in_progress" &&
    amount !== null &&
    dailyTarget !== null &&
    dailyTarget > 0 &&
    amount >= dailyTarget
  ) {
    finalStatus = "completed";
  }

  const { data: saved, error } = await supabase
    .from("activity_logs")
    .upsert(
      {
        user_id: user.id,
        commitment_id: commitmentId,
        local_date: localDate,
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

  const { data: profile } = await supabase
    .from("profiles")
    .select("circle_id")
    .eq("id", user.id)
    .maybeSingle();

  if (finalStatus === "completed" || finalStatus === "recovered") {
    await supabase.from("pilot_events").insert({
      user_id: user.id,
      circle_id: profile?.circle_id ?? "circle_1",
      event_name: "activity_logged",
      metadata: {
        commitment_id: commitmentId,
        local_date: localDate,
        status: finalStatus,
        is_edit: Boolean(existing),
      },
    });
  }

  return NextResponse.json({ ok: true, log: saved });
}

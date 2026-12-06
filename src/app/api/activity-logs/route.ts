import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";

type LogBody = {
  commitmentId?: string;
  localDate?: string;
  status?: "completed" | "rescheduled" | "missed" | "recovered";
  durationMinutes?: number | null;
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

  const status = body.status;
  if (
    !status ||
    !["completed", "rescheduled", "missed", "recovered"].includes(status)
  ) {
    return NextResponse.json({ error: "Invalid log status." }, { status: 400 });
  }

  let commitmentId = body.commitmentId;
  if (!commitmentId) {
    const { data: commitment } = await supabase
      .from("commitments")
      .select("id")
      .eq("user_id", user.id)
      .eq("activity_type", "resistance_training")
      .maybeSingle();
    commitmentId = commitment?.id;
  }

  if (!commitmentId) {
    return NextResponse.json(
      { error: "No active commitment found." },
      { status: 404 }
    );
  }

  // Check if an existing log for this day was originally missed (never hide missed history!)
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
    status === "missed";

  const duration =
    typeof body.durationMinutes === "number" &&
    Number.isFinite(body.durationMinutes) &&
    body.durationMinutes > 0
      ? Math.round(body.durationMinutes)
      : null;

  // Upsert on (user_id, commitment_id, local_date) guarantees idempotency:
  // editing or retrying a log NEVER double-counts a day.
  const { data: saved, error } = await supabase
    .from("activity_logs")
    .upsert(
      {
        user_id: user.id,
        commitment_id: commitmentId,
        local_date: localDate,
        status,
        originally_missed: originallyMissed,
        duration_minutes: duration,
        notes: body.notes?.trim() || null,
        updated_at: new Date().toISOString(),
      },
      {
        onConflict: "user_id,commitment_id,local_date",
      }
    )
    .select(
      "id, local_date, status, originally_missed, duration_minutes, notes, updated_at"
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

  await supabase.from("pilot_events").insert({
    user_id: user.id,
    circle_id: profile?.circle_id ?? "circle_1",
    event_name: "activity_logged",
    metadata: {
      commitment_id: commitmentId,
      local_date: localDate,
      status,
      is_edit: Boolean(existing),
    },
  });

  return NextResponse.json({ ok: true, log: saved });
}

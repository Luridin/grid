import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";

/**
 * POST /api/commitments/reset
 * Clears all active Core and Bonus activities so the user can rebuild their
 * checklist from scratch. Preserves past activity logs in Personal Analytics,
 * clears today's locked checklist, and honestly resets any running streak.
 */
export async function POST(request: Request) {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let localDate = new Date().toISOString().slice(0, 10);
  try {
    const body = (await request.json()) as { localDate?: string };
    if (body.localDate && /^\d{4}-\d{2}-\d{2}$/.test(body.localDate)) {
      localDate = body.localDate;
    }
  } catch {
    // Use default date
  }

  const nowIso = new Date().toISOString();

  // 1. Deactivate all commitments and clear pending T+1 changes
  const { error: clearError } = await supabase
    .from("commitments")
    .update({
      active: false,
      pending_changes: null,
      updated_at: nowIso,
    })
    .eq("user_id", user.id)
    .eq("active", true);

  if (clearError) {
    return NextResponse.json({ error: clearError.message }, { status: 500 });
  }

  // 2. Clear today's locked daily summary snapshot
  await supabase
    .from("daily_summaries")
    .upsert(
      {
        user_id: user.id,
        local_date: localDate,
        locked_core_ids: [],
        locked_targets: {},
        required_core_count: 0,
        completed_core_count: 0,
        completed_bonus_count: 0,
        status: "REST_DAY",
        xp_earned: 0,
        updated_at: nowIso,
      },
      { onConflict: "user_id,local_date" }
    );

  // 3. Honestly reset current_streak so resetting commitments can't game streaks
  await supabase
    .from("user_streaks")
    .upsert(
      {
        user_id: user.id,
        current_streak: 0,
        today_status: "REST_DAY",
        streak_state: "ACTIVE",
        at_risk_date: null,
        recovery_window_expires_at_utc: null,
        updated_at: nowIso,
      },
      { onConflict: "user_id" }
    );

  return NextResponse.json({
    ok: true,
    message:
      "All activities cleared. Tap + Activity to choose a fresh set of commitments.",
  });
}

import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { reconcileDailyState } from "@/lib/gamification";

/**
 * Honest Streak Recovery & Monthly "Forgot to Log" Override (Spec §4.3 & §6):
 * - Permanently flags the missed day as `RECOVERED` (never overwritten as `COMPLETED`)
 * - Restores `current_streak` within the 24-hour Recovery Window
 * - Supports 1 free "Forgot to log" override per calendar month
 */
export async function POST(request: Request) {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: {
    mode?: "forgot_override" | "recovery";
    localDate?: string;
    localHour?: number;
  };
  try {
    body = (await request.json()) as {
      mode?: "forgot_override" | "recovery";
      localDate?: string;
      localHour?: number;
    };
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  const localDate =
    body.localDate && /^\d{4}-\d{2}-\d{2}$/.test(body.localDate)
      ? body.localDate
      : new Date().toISOString().slice(0, 10);
  const localHour =
    typeof body.localHour === "number" && Number.isFinite(body.localHour)
      ? body.localHour
      : 12;
  const mode = body.mode === "forgot_override" ? "forgot_override" : "recovery";

  const { data: streak } = await supabase
    .from("user_streaks")
    .select("*")
    .eq("user_id", user.id)
    .maybeSingle();

  if (
    !streak ||
    streak.streak_state !== "FROZEN_AT_RISK" ||
    !streak.at_risk_date
  ) {
    return NextResponse.json(
      { error: "No streak is currently in a recovery window." },
      { status: 400 }
    );
  }

  if (
    streak.recovery_window_expires_at_utc &&
    new Date(streak.recovery_window_expires_at_utc).getTime() <= Date.now()
  ) {
    return NextResponse.json(
      { error: "The 24-hour recovery window has expired." },
      { status: 410 }
    );
  }

  const currentMonth = localDate.slice(0, 7);
  if (
    mode === "forgot_override" &&
    streak.last_forgot_override_month === currentMonth
  ) {
    return NextResponse.json(
      {
        error:
          "You've already used your 1 monthly 'Forgot to log' override this month.",
      },
      { status: 409 }
    );
  }

  const nowIso = new Date().toISOString();

  // Permanently mark missed calendar cell as RECOVERED (Honest History)
  await supabase
    .from("daily_summaries")
    .update({
      status: "RECOVERED",
      recovered_at_utc: nowIso,
      updated_at: nowIso,
    })
    .eq("user_id", user.id)
    .eq("local_date", streak.at_risk_date);

  const streakUpdates: Record<string, unknown> = {
    streak_state: "ACTIVE",
    at_risk_date: null,
    recovery_window_expires_at_utc: null,
    updated_at: nowIso,
  };
  if (mode === "forgot_override") {
    streakUpdates.last_forgot_override_month = currentMonth;
  }

  await supabase
    .from("user_streaks")
    .update(streakUpdates)
    .eq("user_id", user.id);

  const state = await reconcileDailyState(
    supabase,
    user.id,
    localDate,
    localHour
  );

  return NextResponse.json({
    ok: true,
    recoveredDate: streak.at_risk_date,
    mode,
    state,
  });
}

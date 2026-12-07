import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getIsoWeekKey } from "@/lib/activities";
import { dayOfWeekForIsoDate, shiftIsoDate } from "@/lib/habit-metrics";
import { reconcileDailyState } from "@/lib/gamification";

/**
 * 1-Time Weekly Strength Training Reschedule (Spec §4.3):
 * Allows pushing a scheduled Strength Training session to the next day
 * up to once per calendar week before 23:59 on the scheduled day.
 */
export async function POST(request: Request) {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: { commitmentId?: string; localDate?: string; localHour?: number };
  try {
    body = (await request.json()) as {
      commitmentId?: string;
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

  const currentWeek = getIsoWeekKey(localDate);
  const tomorrowIso = shiftIsoDate(localDate, 1);
  const tomorrowDow = dayOfWeekForIsoDate(tomorrowIso);

  const [{ data: commitment }, { data: streakRow }, { data: todaySummary }] =
    await Promise.all([
      supabase
        .from("commitments")
        .select("*")
        .eq("id", body.commitmentId ?? "")
        .eq("user_id", user.id)
        .eq("active", true)
        .maybeSingle(),
      supabase
        .from("user_streaks")
        .select("last_reschedule_week")
        .eq("user_id", user.id)
        .maybeSingle(),
      supabase
        .from("daily_summaries")
        .select("*")
        .eq("user_id", user.id)
        .eq("local_date", localDate)
        .maybeSingle(),
    ]);

  if (!commitment || commitment.activity_type !== "resistance_training") {
    return NextResponse.json(
      { error: "1-time weekly reschedule applies to Strength Training." },
      { status: 400 }
    );
  }

  if (streakRow?.last_reschedule_week === currentWeek) {
    return NextResponse.json(
      {
        error:
          "You've already used your 1 weekly Strength Training reschedule this week.",
      },
      { status: 409 }
    );
  }

  const nowIso = new Date().toISOString();

  // 1. Mark today's log as rescheduled
  await supabase.from("activity_logs").upsert(
    {
      user_id: user.id,
      commitment_id: commitment.id,
      local_date: localDate,
      status: "rescheduled",
      updated_at: nowIso,
    },
    { onConflict: "user_id,commitment_id,local_date" }
  );

  // 2. Remove Strength Training from today's locked CORE requirement
  if (todaySummary) {
    const nextLocked = (
      (todaySummary.locked_core_ids as string[] | null) ?? []
    ).filter((id) => id !== commitment.id);

    await supabase
      .from("daily_summaries")
      .update({
        locked_core_ids: nextLocked,
        required_core_count: nextLocked.length,
        updated_at: nowIso,
      })
      .eq("id", todaySummary.id);
  }

  // 3. Ensure tomorrow's summary includes Strength Training as a CORE requirement
  const { data: tomorrowSummary } = await supabase
    .from("daily_summaries")
    .select("id, locked_core_ids, locked_targets")
    .eq("user_id", user.id)
    .eq("local_date", tomorrowIso)
    .maybeSingle();

  const tomorrowLocked = new Set<string>(
    (tomorrowSummary?.locked_core_ids as string[] | null) ?? []
  );

  if (!tomorrowSummary) {
    const { data: allActive } = await supabase
      .from("commitments")
      .select("id, tier, scheduled_days, daily_target")
      .eq("user_id", user.id)
      .eq("active", true);

    const targets: Record<string, number> = {};
    for (const c of allActive ?? []) {
      if (
        c.tier === "CORE" &&
        ((c.scheduled_days as number[]).includes(tomorrowDow) ||
          c.id === commitment.id)
      ) {
        tomorrowLocked.add(c.id);
        if (c.daily_target && Number(c.daily_target) > 0) {
          targets[c.id] = Number(c.daily_target);
        }
      }
    }

    await supabase.from("daily_summaries").insert({
      user_id: user.id,
      local_date: tomorrowIso,
      locked_core_ids: Array.from(tomorrowLocked),
      locked_targets: targets,
      required_core_count: tomorrowLocked.size,
      status: "PENDING",
    });
  } else if (!tomorrowLocked.has(commitment.id)) {
    tomorrowLocked.add(commitment.id);
    await supabase
      .from("daily_summaries")
      .update({
        locked_core_ids: Array.from(tomorrowLocked),
        required_core_count: tomorrowLocked.size,
        updated_at: nowIso,
      })
      .eq("id", tomorrowSummary.id);
  }

  // 4. Record weekly reschedule usage
  await supabase.from("user_streaks").upsert(
    {
      user_id: user.id,
      last_reschedule_week: currentWeek,
      updated_at: nowIso,
    },
    { onConflict: "user_id" }
  );

  const state = await reconcileDailyState(
    supabase,
    user.id,
    localDate,
    localHour
  );

  return NextResponse.json({
    ok: true,
    rescheduledTo: tomorrowIso,
    state,
  });
}

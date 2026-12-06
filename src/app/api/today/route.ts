import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { defaultTitleForType } from "@/lib/activities";
import {
  computeOverallDailyCounter,
  shiftIsoDate,
  type ActivityLogRecord,
  type CommitmentRecord,
} from "@/lib/habit-metrics";

export async function GET(request: Request) {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ authenticated: false }, { status: 200 });
  }

  const { searchParams } = new URL(request.url);
  const localDate =
    searchParams.get("date") || new Date().toISOString().slice(0, 10);

  let { data: commitments } = await supabase
    .from("commitments")
    .select("*")
    .eq("user_id", user.id)
    .eq("active", true)
    .order("created_at", { ascending: true });

  // Seed default Resistance Training only if user has zero commitments at all
  if (!commitments || commitments.length === 0) {
    const { count: anyCount } = await supabase
      .from("commitments")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id);

    if ((anyCount ?? 0) === 0) {
      const { data: created } = await supabase
        .from("commitments")
        .insert({
          user_id: user.id,
          activity_type: "resistance_training",
          scheduled_days: [1, 3, 5],
          daily_target: 45,
          target_unit: "min",
          active: true,
        })
        .select("*")
        .single();
      commitments = created ? [created] : [];
    } else {
      commitments = [];
    }
  }

  const normalizedCommitments: CommitmentRecord[] = (commitments ?? []).map(
    (c) => {
      const rec = c as CommitmentRecord;
      return {
        ...rec,
        title: rec.title || defaultTitleForType(rec.activity_type),
        tracking_method:
          rec.tracking_method ||
          (rec.activity_type === "water"
            ? "quantity"
            : rec.activity_type === "step_counter"
              ? "counter"
              : "duration"),
        daily_target:
          rec.daily_target !== null && rec.daily_target !== undefined
            ? Number(rec.daily_target)
            : null,
        step_increment:
          rec.step_increment !== null && rec.step_increment !== undefined
            ? Number(rec.step_increment)
            : rec.activity_type === "water"
              ? 250
              : rec.activity_type === "step_counter"
                ? 500
                : 1,
      };
    }
  );

  const windowStart = shiftIsoDate(localDate, -60);

  const [{ data: logs }, { data: nudgeRows }] = await Promise.all([
    supabase
      .from("activity_logs")
      .select(
        "id, commitment_id, local_date, status, originally_missed, duration_minutes, amount, notes, updated_at"
      )
      .eq("user_id", user.id)
      .gte("local_date", windowStart)
      .order("local_date", { ascending: false }),
    supabase
      .from("nudge_permissions")
      .select(
        `
        friend_id,
        allow_missed_checkin_nudge,
        revoked_at,
        friend:profiles!nudge_permissions_friend_id_fkey (
          id,
          display_name,
          handle
        )
      `
      )
      .eq("member_id", user.id)
      .eq("allow_missed_checkin_nudge", true)
      .is("revoked_at", null),
  ]);

  const normalizedLogs: ActivityLogRecord[] = (logs ?? []).map((l) => ({
    ...l,
    amount: l.amount !== null && l.amount !== undefined ? Number(l.amount) : null,
  }));

  const todayLogsByCommitment: Record<string, ActivityLogRecord> = {};
  for (const log of normalizedLogs) {
    if (log.local_date === localDate) {
      todayLogsByCommitment[log.commitment_id] = log;
    }
  }

  const dailyCounter = computeOverallDailyCounter(
    normalizedCommitments,
    normalizedLogs,
    localDate
  );

  const optedInFriends = (nudgeRows ?? [])
    .map((row) => {
      const friend = Array.isArray(row.friend) ? row.friend[0] : row.friend;
      if (!friend) return null;
      return {
        id: friend.id,
        displayName: friend.display_name,
        handle: friend.handle,
      };
    })
    .filter(Boolean);

  return NextResponse.json(
    {
      authenticated: true,
      localDate,
      commitments: normalizedCommitments,
      todayLogsByCommitment,
      dailyCounter,
      optedInFriends,
    },
    { headers: { "Cache-Control": "no-store, private" } }
  );
}

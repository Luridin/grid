import type { SupabaseClient } from "@supabase/supabase-js";

export type StreakTodayStatus =
  | "PENDING"
  | "COMPLETED"
  | "REST_DAY"
  | "RECOVERY_WINDOW";

export type LiveStreakBadgeData = {
  currentStreak: number;
  todayStatus: StreakTodayStatus;
};

type RawStreakRow = {
  user_id: string;
  current_streak: number | null;
  today_status?: string | null;
  streak_state?: string | null;
  last_completed_date?: string | null;
  recovery_window_expires_at_utc?: string | null;
};

/**
 * Normalizes a `user_streaks` row with lazy expiry evaluation on read
 * so connected friends never see a stale RECOVERY_WINDOW after 24h expires.
 */
export function resolveLiveBadge(row: RawStreakRow | undefined): LiveStreakBadgeData {
  if (!row) {
    return { currentStreak: 0, todayStatus: "PENDING" };
  }

  let streak = Number(row.current_streak ?? 0);
  let status = (row.today_status || "PENDING") as StreakTodayStatus;

  if (row.streak_state === "FROZEN_AT_RISK" || status === "RECOVERY_WINDOW") {
    const expiresAt = row.recovery_window_expires_at_utc
      ? new Date(row.recovery_window_expires_at_utc).getTime()
      : null;
    if (expiresAt !== null && expiresAt <= Date.now()) {
      streak = 0;
      status = "PENDING";
    } else {
      status = "RECOVERY_WINDOW";
    }
  }

  if (
    status !== "COMPLETED" &&
    status !== "REST_DAY" &&
    status !== "RECOVERY_WINDOW"
  ) {
    status = "PENDING";
  }

  return { currentStreak: Math.max(0, streak), todayStatus: status };
}

/**
 * Queries live streaks strictly through the caller's RLS-enforced Supabase client
 * (never bypasses RLS — blocked/non-connected/expired users are automatically filtered out).
 */
export async function fetchLiveStreaksMap(
  supabase: SupabaseClient,
  userIds: string[]
): Promise<Map<string, LiveStreakBadgeData>> {
  const uniqueIds = Array.from(new Set(userIds.filter(Boolean)));
  const result = new Map<string, LiveStreakBadgeData>();
  if (uniqueIds.length === 0) return result;

  const { data } = await supabase
    .from("user_streaks")
    .select(
      "user_id, current_streak, today_status, streak_state, last_completed_date, recovery_window_expires_at_utc"
    )
    .in("user_id", uniqueIds);

  for (const row of (data ?? []) as RawStreakRow[]) {
    result.set(row.user_id, resolveLiveBadge(row));
  }
  return result;
}

"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { createClient } from "@/lib/supabase/client";
import {
  resolveLiveBadge,
  type LiveStreakBadgeData,
} from "@/lib/live-streaks";

type LiveStreakContextValue = {
  streaks: Record<string, LiveStreakBadgeData>;
  hydrateStreaks: (entries: Record<string, LiveStreakBadgeData>) => void;
  setLiveStreak: (userId: string, data: LiveStreakBadgeData) => void;
};

const LiveStreakContext = createContext<LiveStreakContextValue>({
  streaks: {},
  hydrateStreaks: () => {},
  setLiveStreak: () => {},
});

/**
 * Global Realtime subscriber for `public.user_streaks`.
 * RLS automatically scopes both SELECT and Realtime postgres_changes strictly
 * to the logged-in member and their approved, non-blocked connections.
 */
export function LiveStreakProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [streaks, setStreaks] = useState<Record<string, LiveStreakBadgeData>>(
    {}
  );

  const hydrateStreaks = useCallback(
    (entries: Record<string, LiveStreakBadgeData>) => {
      const keys = Object.keys(entries);
      if (keys.length === 0) return;
      setStreaks((prev) => {
        let changed = false;
        const next = { ...prev };
        for (const uid of keys) {
          const incoming = entries[uid];
          const curr = prev[uid];
          if (
            !curr ||
            curr.currentStreak !== incoming.currentStreak ||
            curr.todayStatus !== incoming.todayStatus
          ) {
            next[uid] = incoming;
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    },
    []
  );

  const setLiveStreak = useCallback(
    (userId: string, data: LiveStreakBadgeData) => {
      if (!userId) return;
      setStreaks((prev) => {
        const curr = prev[userId];
        if (
          curr &&
          curr.currentStreak === data.currentStreak &&
          curr.todayStatus === data.todayStatus
        ) {
          return prev;
        }
        return { ...prev, [userId]: data };
      });
    },
    []
  );

  useEffect(() => {
    let supabase: ReturnType<typeof createClient>;
    try {
      supabase = createClient();
    } catch {
      return;
    }

    let channel: ReturnType<typeof supabase.channel> | null = null;
    let active = true;

    async function subscribeRealtime() {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!active || !session?.user) return;

      // Seed initial accessible streaks (self + approved friends via RLS)
      const { data: rows } = await supabase
        .from("user_streaks")
        .select(
          "user_id, current_streak, today_status, streak_state, last_completed_date, recovery_window_expires_at_utc"
        );

      if (active && rows && rows.length > 0) {
        const initial: Record<string, LiveStreakBadgeData> = {};
        for (const r of rows) {
          initial[r.user_id] = resolveLiveBadge(r);
        }
        hydrateStreaks(initial);
      }

      if (!active) return;

      channel = supabase
        .channel("grid-live-streaks")
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "user_streaks",
          },
          (payload) => {
            const row = (payload.new ?? null) as {
              user_id?: string;
              current_streak?: number;
              today_status?: string;
              streak_state?: string;
              last_completed_date?: string | null;
              recovery_window_expires_at_utc?: string | null;
            } | null;

            if (!row?.user_id) return;
            setLiveStreak(
              row.user_id,
              resolveLiveBadge({
                user_id: row.user_id,
                current_streak: row.current_streak ?? 0,
                today_status: row.today_status,
                streak_state: row.streak_state,
                last_completed_date: row.last_completed_date,
                recovery_window_expires_at_utc:
                  row.recovery_window_expires_at_utc,
              })
            );
          }
        )
        .subscribe();
    }

    void subscribeRealtime();

    const {
      data: { subscription: authSub },
    } = supabase.auth.onAuthStateChange(() => {
      if (channel) {
        void supabase.removeChannel(channel);
        channel = null;
      }
      void subscribeRealtime();
    });

    return () => {
      active = false;
      authSub.unsubscribe();
      if (channel) {
        void supabase.removeChannel(channel);
      }
    };
  }, [hydrateStreaks, setLiveStreak]);

  const value = useMemo(
    () => ({ streaks, hydrateStreaks, setLiveStreak }),
    [streaks, hydrateStreaks, setLiveStreak]
  );

  return (
    <LiveStreakContext.Provider value={value}>
      {children}
    </LiveStreakContext.Provider>
  );
}

export function useLiveStreaks() {
  return useContext(LiveStreakContext);
}

export function useLiveStreak(
  userId?: string | null,
  fallback?: LiveStreakBadgeData
): LiveStreakBadgeData {
  const { streaks } = useContext(LiveStreakContext);
  if (userId && streaks[userId]) {
    return streaks[userId];
  }
  return fallback ?? { currentStreak: 0, todayStatus: "PENDING" };
}

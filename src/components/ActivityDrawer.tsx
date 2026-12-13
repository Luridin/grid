"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Bell } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useLiveStreaks } from "@/components/LiveStreakProvider";
import type { LiveStreakBadgeData } from "@/lib/live-streaks";

type NotificationsSummaryPayload = {
  authenticated: boolean;
  unreadCount?: number;
  liveStreaks?: Record<string, LiveStreakBadgeData>;
};

export function ActivityBellButton() {
  const { hydrateStreaks } = useLiveStreaks();
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    let active = true;

    const refresh = () => {
      fetch("/api/notifications", { cache: "no-store" })
        .then((res) => res.json() as Promise<NotificationsSummaryPayload>)
        .then((data) => {
          if (!active || !data.authenticated) return;
          setUnreadCount(data.unreadCount ?? 0);
          if (data.liveStreaks) {
            hydrateStreaks(data.liveStreaks);
          }
        })
        .catch(() => {
          // Non-critical
        });
    };

    refresh();

    let supabase: ReturnType<typeof createClient>;
    try {
      supabase = createClient();
    } catch {
      return () => {
        active = false;
      };
    }

    const channel = supabase
      .channel("grid-live-notifications")
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "notifications",
        },
        () => {
          refresh();
        }
      )
      .subscribe();

    return () => {
      active = false;
      void supabase.removeChannel(channel);
    };
  }, [hydrateStreaks]);

  return (
    <Link
      href="/notifications"
      aria-label="Notifications"
      className="relative w-9 h-9 rounded-full border border-border bg-surface text-foreground flex items-center justify-center hover:border-grid-blue/50 active:scale-95 transition"
    >
      <Bell className="w-4 h-4" />
      {unreadCount > 0 && (
        <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-grid-blue text-white font-mono text-[10px] font-bold flex items-center justify-center">
          {unreadCount > 9 ? "9+" : unreadCount}
        </span>
      )}
    </Link>
  );
}

"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, Bell } from "lucide-react";
import { AuthGate } from "@/components/AuthGate";
import { GridLogo } from "@/components/GridLogo";
import { NotificationsSkeleton } from "@/components/GridSkeletons";
import { MemberAvatar } from "@/components/MemberAvatar";
import { UserIdentity } from "@/components/UserIdentity";
import { useLiveStreaks } from "@/components/LiveStreakProvider";
import { createClient } from "@/lib/supabase/client";
import type { LiveStreakBadgeData } from "@/lib/live-streaks";

type NotificationItem = {
  id: string;
  actorId: string;
  actorName: string;
  actorHandle: string;
  actorAvatarUrl?: string | null;
  actorStreak?: LiveStreakBadgeData;
  kind: "reaction" | "reply" | "nudge" | "intro_request" | "intro_accepted";
  postId: string | null;
  connectionId: string | null;
  preview: string;
  read: boolean;
  createdAt: string;
};

type NotificationsPayload = {
  authenticated: boolean;
  unreadCount?: number;
  notifications?: NotificationItem[];
  liveStreaks?: Record<string, LiveStreakBadgeData>;
};

function formatShortTime(iso: string) {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.max(0, Math.floor(diffMs / 60000));
  if (mins < 1) return "now";
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h`;
  return `${Math.floor(hrs / 24)}d`;
}

export default function NotificationsPage() {
  const router = useRouter();
  const { hydrateStreaks } = useLiveStreaks();
  const [loading, setLoading] = useState(true);
  const [authenticated, setAuthenticated] = useState(true);
  const [items, setItems] = useState<NotificationItem[]>([]);

  const loadNotifications = useCallback(
    async (markAsRead: boolean) => {
      try {
        const res = await fetch("/api/notifications", { cache: "no-store" });
        const data = (await res.json()) as NotificationsPayload;
        if (!data.authenticated) {
          setAuthenticated(false);
          return;
        }
        setAuthenticated(true);
        setItems(data.notifications ?? []);
        if (data.liveStreaks) {
          hydrateStreaks(data.liveStreaks);
        }
        if (markAsRead && (data.unreadCount ?? 0) > 0) {
          void fetch("/api/notifications", { method: "PATCH" });
        }
      } finally {
        setLoading(false);
      }
    },
    [hydrateStreaks]
  );

  useEffect(() => {
    void loadNotifications(true);

    let supabase: ReturnType<typeof createClient>;
    try {
      supabase = createClient();
    } catch {
      return;
    }

    const channel = supabase
      .channel("grid-notifications-page")
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "notifications",
        },
        () => {
          void loadNotifications(true);
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [loadNotifications]);

  if (loading) {
    return <NotificationsSkeleton />;
  }

  if (!authenticated) {
    return <AuthGate />;
  }

  return (
    <div className="flex flex-col flex-1">
      <header className="sticky top-0 z-30 bg-background/85 backdrop-blur-xl border-b border-border/70 px-4 pt-safe pb-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => router.back()}
            aria-label="Go back"
            className="p-1.5 -ml-1 rounded-full hover:bg-surface-muted transition"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="flex items-center gap-1.5">
            <GridLogo className="w-[18px] h-6 text-foreground" />
            <h1 className="text-xl font-bold tracking-[-0.04em]">GRID</h1>
          </div>
          <span className="text-xs font-medium text-muted">/ Notifications</span>
        </div>

        <span className="font-mono text-xs text-muted">{items.length}</span>
      </header>

      <div className="px-4 py-4">
        {items.length === 0 ? (
          <div className="club-panel p-10 text-center space-y-2">
            <div className="w-11 h-11 rounded-2xl bg-surface-muted text-muted mx-auto flex items-center justify-center">
              <Bell className="w-5 h-5" />
            </div>
            <p className="text-sm font-semibold">No notifications yet</p>
            <p className="text-xs text-muted leading-relaxed">
              Reactions, replies, nudges, and friend introductions will appear
              here.
            </p>
          </div>
        ) : (
          <ul className="club-panel divide-y divide-border overflow-hidden">
            {items.map((n) => {
              const href =
                n.kind === "intro_request" || n.kind === "intro_accepted"
                  ? "/circle"
                  : n.kind === "nudge"
                    ? "/today"
                    : n.postId
                      ? `/?post=${encodeURIComponent(n.postId)}`
                      : "/";

              return (
                <li
                  key={n.id}
                  className={n.read ? "" : "bg-grid-blue-soft/35"}
                >
                  <Link
                    href={href}
                    className="px-4 py-3.5 flex items-start gap-3 hover:bg-surface-muted/50 transition"
                  >
                    <MemberAvatar
                      seed={n.actorId}
                      name={n.actorName}
                      handle={n.actorHandle}
                      avatarUrl={n.actorAvatarUrl}
                      size="sm"
                    />
                    <div className="flex-1 min-w-0 text-xs leading-relaxed">
                      <UserIdentity
                        userId={n.actorId}
                        name={n.actorName}
                        initialStreak={n.actorStreak}
                        size="xs"
                        inline
                        className="mr-1.5"
                      />
                      <span className="text-foreground/85">{n.preview}</span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0 mt-0.5">
                      {!n.read && (
                        <span className="w-1.5 h-1.5 rounded-full bg-grid-blue" />
                      )}
                      <span className="font-mono text-[10px] text-muted">
                        {formatShortTime(n.createdAt)}
                      </span>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}

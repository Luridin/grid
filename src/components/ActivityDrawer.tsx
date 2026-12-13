"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { Bell, Loader2, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { MemberAvatar } from "@/components/MemberAvatar";
import { GRID_SPRING, UserIdentity } from "@/components/UserIdentity";
import { useLiveStreaks } from "@/components/LiveStreakProvider";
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

const emptySubscribe = () => () => {};

export function ActivityBellButton() {
  const isClient = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
  const { hydrateStreaks } = useLiveStreaks();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [items, setItems] = useState<NotificationItem[]>([]);

  const loadNotifications = useCallback(async () => {
    try {
      const res = await fetch("/api/notifications", { cache: "no-store" });
      const data = (await res.json()) as NotificationsPayload;
      if (!data.authenticated) return;
      setUnreadCount(data.unreadCount ?? 0);
      setItems(data.notifications ?? []);
      if (data.liveStreaks) {
        hydrateStreaks(data.liveStreaks);
      }
    } finally {
      setLoading(false);
    }
  }, [hydrateStreaks]);

  useEffect(() => {
    void loadNotifications();

    let supabase: ReturnType<typeof createClient>;
    try {
      supabase = createClient();
    } catch {
      return;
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
          void loadNotifications();
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [loadNotifications]);

  async function handleOpen() {
    setOpen(true);
    setLoading(items.length === 0);
    await loadNotifications();
    if (unreadCount > 0) {
      setUnreadCount(0);
      setItems((prev) => prev.map((n) => ({ ...n, read: true })));
      void fetch("/api/notifications", { method: "PATCH" });
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => void handleOpen()}
        aria-label="Activity notifications"
        className="relative w-9 h-9 rounded-full border border-border bg-surface text-foreground flex items-center justify-center hover:border-grid-blue/50 active:scale-95 transition"
      >
        <Bell className="w-4 h-4" />
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-grid-blue text-white font-mono text-[10px] font-bold flex items-center justify-center">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {isClient &&
        createPortal(
          <AnimatePresence>
            {open && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.16 }}
                onClick={(e) => {
                  if (e.target === e.currentTarget) setOpen(false);
                }}
                className="fixed inset-0 z-[70] bg-black/50 backdrop-blur-[2px] flex items-end justify-center"
              >
                <motion.div
                  initial={{ y: "100%" }}
                  animate={{ y: 0 }}
                  exit={{ y: "100%" }}
                  transition={GRID_SPRING}
                  className="w-full max-w-[430px] max-h-[80dvh] flex flex-col bg-surface rounded-t-3xl border-t border-border pb-safe"
                >
                  <div className="px-5 pt-5 pb-3 border-b border-border flex items-center justify-between shrink-0">
                    <h2 className="text-base font-bold tracking-tight">
                      Activity
                    </h2>
                    <button
                      type="button"
                      onClick={() => setOpen(false)}
                      aria-label="Close activity"
                      className="p-1.5 rounded-full hover:bg-surface-muted"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="flex-1 overflow-y-auto divide-y divide-border">
                    {loading ? (
                      <div className="py-14 flex items-center justify-center gap-2 text-xs text-muted">
                        <Loader2 className="w-4 h-4 animate-spin text-grid-blue" />
                        Loading activity...
                      </div>
                    ) : items.length === 0 ? (
                      <div className="py-14 px-6 text-center space-y-1">
                        <p className="text-sm font-semibold">No activity yet</p>
                        <p className="text-xs text-muted">
                          Reactions, replies, nudges, and introductions appear
                          here.
                        </p>
                      </div>
                    ) : (
                      items.map((n) => {
                        const href =
                          n.kind === "intro_request" ||
                          n.kind === "intro_accepted"
                            ? "/circle"
                            : "/";
                        return (
                          <Link
                            key={n.id}
                            href={href}
                            onClick={() => setOpen(false)}
                            className="px-5 py-3.5 flex items-start gap-3 hover:bg-surface-muted/50 transition"
                          >
                            <MemberAvatar
                              seed={n.actorId}
                              name={n.actorName}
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
                              <span className="text-foreground/85">
                                {n.preview}
                              </span>
                            </div>
                            <span className="font-mono text-[10px] text-muted shrink-0 mt-0.5">
                              {formatShortTime(n.createdAt)}
                            </span>
                          </Link>
                        );
                      })
                    )}
                  </div>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </>
  );
}

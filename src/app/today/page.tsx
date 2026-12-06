"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import {
  BellRing,
  CalendarClock,
  Check,
  CheckCircle2,
  Dumbbell,
  Loader2,
  Share2,
  Sparkles,
} from "lucide-react";
import { AuthGate } from "@/components/AuthGate";

const WEEK_HEADERS = [
  { label: "M", jsDay: 1 },
  { label: "T", jsDay: 2 },
  { label: "W", jsDay: 3 },
  { label: "T", jsDay: 4 },
  { label: "F", jsDay: 5 },
  { label: "S", jsDay: 6 },
  { label: "S", jsDay: 0 },
];

type ActivityLog = {
  id: string;
  local_date: string;
  status: "completed" | "rescheduled" | "missed" | "recovered";
  originally_missed: boolean;
  duration_minutes: number | null;
  notes: string | null;
};

type TodayPayload = {
  authenticated: boolean;
  commitment?: {
    id: string;
    activity_type: string;
    scheduled_days: number[];
  } | null;
  todayLog?: ActivityLog | null;
  recentLogs?: ActivityLog[];
  optedInFriends?: { id: string; displayName: string; handle: string }[];
};

const emptySubscribe = () => () => {};

function getLocalIsoDate() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getLocalTodayLabel() {
  return new Intl.DateTimeFormat("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "short",
  }).format(new Date());
}

export default function TodayPage() {
  const todayLabel = useSyncExternalStore(
    emptySubscribe,
    getLocalTodayLabel,
    () => "Today"
  );
  const localDate = useSyncExternalStore(
    emptySubscribe,
    getLocalIsoDate,
    () => ""
  );

  const [loading, setLoading] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);
  const [commitmentId, setCommitmentId] = useState<string | null>(null);
  const [scheduledDays, setScheduledDays] = useState<number[]>([1, 3, 5]);
  const [todayLog, setTodayLog] = useState<ActivityLog | null>(null);
  const [recentLogs, setRecentLogs] = useState<ActivityLog[]>([]);
  const [optedInFriends, setOptedInFriends] = useState<
    { id: string; displayName: string; handle: string }[]
  >([]);

  const [duration, setDuration] = useState("45");
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [sharedToFeed, setSharedToFeed] = useState(false);
  const [nudgeSentTo, setNudgeSentTo] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadToday = useCallback(async (dateStr: string) => {
    try {
      const qs = dateStr ? `?date=${encodeURIComponent(dateStr)}` : "";
      const res = await fetch(`/api/today${qs}`, { cache: "no-store" });
      const data = (await res.json()) as TodayPayload;
      if (!data.authenticated) {
        setAuthenticated(false);
        setLoading(false);
        return;
      }
      setAuthenticated(true);
      setCommitmentId(data.commitment?.id ?? null);
      setScheduledDays(data.commitment?.scheduled_days ?? [1, 3, 5]);
      setTodayLog(data.todayLog ?? null);
      if (data.todayLog?.duration_minutes) {
        setDuration(String(data.todayLog.duration_minutes));
      }
      setRecentLogs(data.recentLogs ?? []);
      setOptedInFriends(data.optedInFriends ?? []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (localDate) {
      void loadToday(localDate);
    }
  }, [localDate, loadToday]);

  async function saveLog(nextStatus: "completed" | "rescheduled") {
    if (!localDate) return;
    setSaving(true);
    setFeedback(null);
    try {
      const parsedDuration = Number.parseInt(duration, 10);
      const res = await fetch("/api/activity-logs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          commitmentId,
          localDate,
          status: nextStatus,
          durationMinutes:
            nextStatus === "completed" && Number.isFinite(parsedDuration)
              ? parsedDuration
              : null,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        log?: ActivityLog;
        error?: string;
      };
      if (!res.ok) {
        setFeedback(data.error || "Could not save log.");
      } else {
        setEditing(false);
        await loadToday(localDate);
      }
    } finally {
      setSaving(false);
    }
  }

  async function shareCheckin() {
    if (!todayLog) return;
    const formData = new FormData();
    formData.append("kind", "checkin");
    formData.append(
      "caption",
      todayLog.duration_minutes
        ? `Completed resistance training (${todayLog.duration_minutes} mins).`
        : "Completed today's resistance training session."
    );
    formData.append("commitmentLogId", todayLog.id);
    const res = await fetch("/api/posts", { method: "POST", body: formData });
    if (res.ok) {
      setSharedToFeed(true);
    }
  }

  async function sendNudge(friendId: string, name: string) {
    const res = await fetch("/api/nudges", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ friendId, localDate }),
    });
    if (res.ok) {
      setNudgeSentTo(name);
    } else {
      const data = (await res.json()) as { error?: string };
      setFeedback(data.error || "Could not send check-in prompt.");
    }
  }

  if (loading) {
    return (
      <div className="flex-1 flex items-center justify-center py-20 text-xs text-muted gap-2">
        <Loader2 className="w-4 h-4 animate-spin text-accent" />
        Loading today&apos;s plan...
      </div>
    );
  }

  if (!authenticated) {
    return <AuthGate />;
  }

  const scheduledSet = new Set(scheduledDays);
  const completedDates = new Set(
    recentLogs
      .filter((l) => l.status === "completed" || l.status === "recovered")
      .map((l) => l.local_date)
  );

  const showLoggedState = todayLog?.status === "completed" && !editing;
  const scheduledLabels = WEEK_HEADERS.filter((w) =>
    scheduledSet.has(w.jsDay)
  )
    .map((w) => w.label)
    .join(" · ");

  return (
    <div className="flex flex-col">
      <header className="sticky top-0 z-30 bg-background/90 backdrop-blur-md border-b border-border px-5 pt-safe pb-3">
        <p className="text-xs font-mono uppercase tracking-wider text-muted">
          {todayLabel}
        </p>
        <h1 className="text-lg font-semibold tracking-tight">Today</h1>
      </header>

      <div className="px-4 py-4 space-y-4">
        <section className="bg-surface border border-border rounded-2xl p-4 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-accent-soft text-accent flex items-center justify-center">
                <Dumbbell className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-sm font-semibold">Resistance training</h2>
                <p className="text-xs text-muted">
                  Days: {scheduledLabels || "Flexible"} · Private by default
                </p>
              </div>
            </div>
            <span
              className={`text-[11px] font-medium px-2.5 py-1 rounded-full ${
                todayLog?.status === "completed"
                  ? "bg-accent-soft text-accent"
                  : todayLog?.status === "rescheduled"
                    ? "bg-warn-soft text-warn"
                    : "bg-surface-muted text-muted"
              }`}
            >
              {todayLog?.status === "completed"
                ? "Logged"
                : todayLog?.status === "rescheduled"
                  ? "Rescheduled"
                  : "Not logged"}
            </span>
          </div>

          <div className="grid grid-cols-7 gap-1.5 pt-1">
            {WEEK_HEADERS.map((day, idx) => {
              const isScheduled = scheduledSet.has(day.jsDay);
              const isDoneToday =
                todayLog?.status === "completed" &&
                new Date().getDay() === day.jsDay;
              return (
                <div
                  key={`${day.label}-${idx}`}
                  className={`flex flex-col items-center py-2 rounded-xl border text-xs font-mono ${
                    isDoneToday
                      ? "bg-accent text-white border-accent"
                      : isScheduled
                        ? "bg-surface-muted border-border text-foreground"
                        : "bg-transparent border-transparent text-muted/60"
                  }`}
                >
                  <span>{day.label}</span>
                  <span className="mt-1 h-3 flex items-center">
                    {isDoneToday ? (
                      <Check className="w-3 h-3" />
                    ) : isScheduled ? (
                      "•"
                    ) : (
                      "–"
                    )}
                  </span>
                </div>
              );
            })}
          </div>

          {showLoggedState ? (
            <div className="rounded-xl bg-accent-soft/70 border border-accent/20 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium text-accent inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" />
                  Logged for {todayLog.local_date}
                  {todayLog.duration_minutes
                    ? ` (${todayLog.duration_minutes}m)`
                    : ""}
                </p>
                <button
                  type="button"
                  onClick={() => setEditing(true)}
                  className="text-[11px] text-accent underline underline-offset-2"
                >
                  Edit
                </button>
              </div>

              <button
                type="button"
                onClick={() => void shareCheckin()}
                disabled={sharedToFeed}
                className="w-full py-2 rounded-lg bg-surface border border-accent/30 text-accent text-xs font-medium inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
              >
                <Share2 className="w-3.5 h-3.5" />
                {sharedToFeed
                  ? "Shared to your circle feed"
                  : "Share check-in to circle feed"}
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between bg-surface-muted rounded-xl px-3 py-2">
                <label htmlFor="duration" className="text-xs text-muted">
                  Duration (optional, mins)
                </label>
                <input
                  id="duration"
                  type="number"
                  min={5}
                  max={240}
                  value={duration}
                  onChange={(e) => setDuration(e.target.value)}
                  className="w-16 text-right font-mono text-sm bg-surface border border-border rounded-lg px-2 py-1"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void saveLog("completed")}
                  className="py-2.5 rounded-xl bg-accent text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 disabled:opacity-50 active:scale-[0.98] transition"
                >
                  {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Log workout
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void saveLog("rescheduled")}
                  className="py-2.5 rounded-xl border border-border bg-surface text-foreground text-xs font-medium inline-flex items-center justify-center gap-1.5 disabled:opacity-50 active:scale-[0.98] transition"
                >
                  <CalendarClock className="w-3.5 h-3.5" />
                  Reschedule
                </button>
              </div>
            </div>
          )}

          {feedback && (
            <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl p-2.5">
              {feedback}
            </p>
          )}

          {recentLogs.length > 0 && (
            <div className="pt-2 border-t border-border space-y-1.5">
              <p className="text-[11px] font-medium text-muted uppercase tracking-wider">
                Recent history ({completedDates.size} completed)
              </p>
              <div className="flex flex-wrap gap-1.5">
                {recentLogs.slice(0, 7).map((log) => (
                  <span
                    key={log.id}
                    className={`font-mono text-[11px] px-2 py-0.5 rounded-md border ${
                      log.status === "completed" || log.status === "recovered"
                        ? "bg-accent-soft border-accent/30 text-accent"
                        : log.status === "rescheduled"
                          ? "bg-warn-soft border-warn/30 text-warn"
                          : "bg-surface-muted border-border text-muted"
                    }`}
                  >
                    {log.local_date.slice(5)} · {log.status}
                  </span>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* Opt-in Friend Support Card */}
        <section className="bg-surface border border-border rounded-2xl p-4 space-y-3">
          <div className="flex items-center gap-2">
            <BellRing className="w-4 h-4 text-muted" />
            <h2 className="text-sm font-semibold">Ask a friend to check in</h2>
          </div>
          <p className="text-xs text-muted leading-relaxed">
            Only friends you explicitly opt in on the Circle tab can receive a
            check-in prompt. Revoking permission immediately stops nudges.
          </p>

          {optedInFriends.length === 0 ? (
            <Link
              href="/circle"
              className="inline-block text-xs font-medium text-accent underline underline-offset-2"
            >
              Enable a trusted friend on the Circle tab →
            </Link>
          ) : (
            <div className="flex flex-wrap gap-2">
              {optedInFriends.map((friend) => {
                const sent = nudgeSentTo === friend.displayName;
                return (
                  <button
                    key={friend.id}
                    type="button"
                    onClick={() => void sendNudge(friend.id, friend.displayName)}
                    className={`px-3 py-1.5 rounded-full text-xs font-medium border transition ${
                      sent
                        ? "bg-accent-soft border-accent text-accent"
                        : "border-border bg-background hover:bg-surface-muted"
                    }`}
                  >
                    {sent
                      ? `Prompt sent to ${friend.displayName}`
                      : `Ask ${friend.displayName}`}
                  </button>
                );
              })}
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-dashed border-border p-4 space-y-1.5">
          <p className="text-xs font-medium inline-flex items-center gap-1.5 text-muted">
            <Sparkles className="w-3.5 h-3.5" />
            Pilot scope: 1 commitment
          </p>
          <p className="text-xs text-muted leading-relaxed">
            Meditation, sunlight exposure, water intake, and the rest-day-safe
            daily counter unlock in the Planned MVP after pilot validation.
          </p>
        </section>
      </div>
    </div>
  );
}

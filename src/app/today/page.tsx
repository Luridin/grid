"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import {
  BarChart3,
  BellRing,
  CalendarClock,
  Check,
  CheckCircle2,
  Flame,
  Loader2,
  Minus,
  Plus,
  Settings2,
  Share2,
} from "lucide-react";
import { AuthGate } from "@/components/AuthGate";
import {
  ActivityFormModal,
  ActivityIcon,
  type EditableCommitment,
} from "@/components/ActivityFormModal";
import { PersonalAnalyticsPanel } from "@/components/PersonalAnalyticsPanel";
import type { TrackingMethod } from "@/lib/activities";

const DAY_LABELS = ["S", "M", "T", "W", "T", "F", "S"];

type ActivityLog = {
  id: string;
  commitment_id: string;
  local_date: string;
  status: "in_progress" | "completed" | "rescheduled" | "missed" | "recovered";
  originally_missed: boolean;
  duration_minutes: number | null;
  amount: number | null;
  notes: string | null;
};

type DayStatus = {
  date: string;
  dow: number;
  dueCount: number;
  completedCount: number;
  status: "complete" | "partial" | "missed" | "rest" | "pending";
};

type TodayPayload = {
  authenticated: boolean;
  localDate: string;
  commitments: EditableCommitment[];
  todayLogsByCommitment: Record<string, ActivityLog>;
  dailyCounter: {
    todayDueCount: number;
    todayCompletedDueCount: number;
    todayTotalCompletedCount: number;
    currentStreak: number;
    bestStreak: number;
    last7Days: DayStatus[];
  };
  optedInFriends: { id: string; displayName: string; handle: string }[];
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

function getLocalDayOfWeek() {
  return new Date().getDay();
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
  const todayDow = useSyncExternalStore(
    emptySubscribe,
    getLocalDayOfWeek,
    () => 1
  );

  const [tab, setTab] = useState<"daily" | "analytics">("daily");
  const [loading, setLoading] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);
  const [commitments, setCommitments] = useState<EditableCommitment[]>([]);
  const [todayLogs, setTodayLogs] = useState<Record<string, ActivityLog>>({});
  const [dailyCounter, setDailyCounter] = useState<
    TodayPayload["dailyCounter"] | null
  >(null);
  const [optedInFriends, setOptedInFriends] = useState<
    { id: string; displayName: string; handle: string }[]
  >([]);

  const [durationDrafts, setDurationDrafts] = useState<Record<string, string>>(
    {}
  );
  const [amountDrafts, setAmountDrafts] = useState<Record<string, string>>({});
  const [editingLogIds, setEditingLogIds] = useState<Record<string, boolean>>(
    {}
  );
  const [savingId, setSavingId] = useState<string | null>(null);
  const [sharedIds, setSharedIds] = useState<Record<string, boolean>>({});
  const [nudgeSentTo, setNudgeSentTo] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [analyticsRefreshKey, setAnalyticsRefreshKey] = useState(0);

  // Add / Customize activity modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingCommitment, setEditingCommitment] =
    useState<EditableCommitment | null>(null);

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
      setCommitments(data.commitments ?? []);
      setTodayLogs(data.todayLogsByCommitment ?? {});
      setDailyCounter(data.dailyCounter ?? null);
      setOptedInFriends(data.optedInFriends ?? []);

      // Seed default inputs from existing logs or targets
      setDurationDrafts((prev) => {
        const next = { ...prev };
        for (const c of data.commitments ?? []) {
          const log = data.todayLogsByCommitment?.[c.id];
          if (log?.duration_minutes) {
            next[c.id] = String(log.duration_minutes);
          } else if (!next[c.id]) {
            next[c.id] = String(c.daily_target ?? 30);
          }
        }
        return next;
      });
      setAmountDrafts((prev) => {
        const next = { ...prev };
        for (const c of data.commitments ?? []) {
          const log = data.todayLogsByCommitment?.[c.id];
          if (log?.amount !== null && log?.amount !== undefined) {
            next[c.id] = String(log.amount);
          } else if (next[c.id] === undefined) {
            next[c.id] = "0";
          }
        }
        return next;
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (localDate) {
      void loadToday(localDate);
    }
  }, [localDate, loadToday]);

  async function saveActivityLog(
    commitment: EditableCommitment,
    status: "in_progress" | "completed" | "rescheduled",
    overrides?: { durationMinutes?: number | null; amount?: number | null }
  ) {
    if (!localDate) return;
    setSavingId(commitment.id);
    setFeedback(null);
    try {
      const res = await fetch("/api/activity-logs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          commitmentId: commitment.id,
          localDate,
          status,
          durationMinutes: overrides?.durationMinutes ?? null,
          amount: overrides?.amount ?? null,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setFeedback(data.error || "Could not save activity log.");
      } else {
        setEditingLogIds((prev) => ({ ...prev, [commitment.id]: false }));
        setAnalyticsRefreshKey((k) => k + 1);
        await loadToday(localDate);
      }
    } finally {
      setSavingId(null);
    }
  }

  async function adjustAmount(commitment: EditableCommitment, delta: number) {
    const existingLog = todayLogs[commitment.id];
    const current = existingLog?.amount ?? Number(amountDrafts[commitment.id] || 0);
    const nextAmount = Math.max(0, Math.round((current + delta) * 100) / 100);
    setAmountDrafts((prev) => ({ ...prev, [commitment.id]: String(nextAmount) }));

    const target = commitment.daily_target ?? 0;
    const status =
      target > 0 && nextAmount >= target ? "completed" : "in_progress";
    await saveActivityLog(commitment, status, { amount: nextAmount });
  }

  async function shareCheckin(
    commitment: EditableCommitment,
    log: ActivityLog
  ) {
    let summary = `Completed ${commitment.title}.`;
    if (commitment.tracking_method === "duration" && log.duration_minutes) {
      summary = `Completed ${commitment.title} (${log.duration_minutes} ${commitment.target_unit || "min"}).`;
    } else if (
      (commitment.tracking_method === "quantity" ||
        commitment.tracking_method === "counter") &&
      log.amount !== null
    ) {
      summary = `Completed ${commitment.title} (${log.amount.toLocaleString()} ${commitment.target_unit || ""}).`.trim();
    }

    const formData = new FormData();
    formData.append("kind", "checkin");
    formData.append("caption", summary);
    formData.append("commitmentLogId", log.id);

    const res = await fetch("/api/posts", { method: "POST", body: formData });
    if (res.ok) {
      setSharedIds((prev) => ({ ...prev, [commitment.id]: true }));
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
        Loading today&apos;s activities...
      </div>
    );
  }

  if (!authenticated) {
    return <AuthGate />;
  }

  const existingPresetTypes = new Set(
    commitments
      .filter((c) => c.activity_type !== "custom")
      .map((c) => c.activity_type)
  );

  const dueCount = dailyCounter?.todayDueCount ?? 0;
  const doneDueCount = dailyCounter?.todayCompletedDueCount ?? 0;
  const totalDoneToday = dailyCounter?.todayTotalCompletedCount ?? 0;
  const progressPct =
    dueCount > 0 ? Math.min(100, Math.round((doneDueCount / dueCount) * 100)) : totalDoneToday > 0 ? 100 : 0;

  return (
    <div className="flex flex-col">
      <header className="sticky top-0 z-30 bg-background/90 backdrop-blur-md border-b border-border px-5 pt-safe pb-3 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-mono uppercase tracking-wider text-muted">
              {todayLabel}
            </p>
            <h1 className="text-lg font-semibold tracking-tight">Today</h1>
          </div>

          <button
            type="button"
            onClick={() => {
              setEditingCommitment(null);
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-full bg-foreground text-background text-xs font-medium px-3.5 py-2 active:scale-95 transition"
          >
            <Plus className="w-3.5 h-3.5" />
            Activity
          </button>
        </div>

        {/* Daily vs Personal Analytics switcher */}
        <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-surface-muted border border-border">
          <button
            type="button"
            onClick={() => setTab("daily")}
            className={`py-1.5 rounded-lg text-xs font-medium transition ${
              tab === "daily"
                ? "bg-surface text-foreground shadow-xs"
                : "text-muted hover:text-foreground"
            }`}
          >
            Daily Activities
          </button>
          <button
            type="button"
            onClick={() => setTab("analytics")}
            className={`py-1.5 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1.5 transition ${
              tab === "analytics"
                ? "bg-surface text-foreground shadow-xs"
                : "text-muted hover:text-foreground"
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" />
            Analytics
          </button>
        </div>
      </header>

      <div className="px-4 py-4 space-y-4">
        {feedback && (
          <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl p-3">
            {feedback}
          </p>
        )}

        {tab === "analytics" ? (
          <PersonalAnalyticsPanel
            localDate={localDate}
            refreshKey={analyticsRefreshKey}
          />
        ) : (
          <>
            {/* Daily Activities Counter + Streak Strip */}
            <section className="bg-surface border border-border rounded-2xl p-4 space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-[11px] font-medium uppercase tracking-wider text-muted">
                    Daily counter
                  </p>
                  <p className="text-xl font-semibold font-mono mt-0.5">
                    {dueCount > 0
                      ? `${doneDueCount} / ${dueCount}`
                      : `${totalDoneToday} logged`}
                    <span className="text-xs font-sans font-normal text-muted ml-1.5">
                      {dueCount > 0 ? "due today" : "rest day"}
                    </span>
                  </p>
                </div>

                <div className="flex items-center gap-1.5 rounded-full bg-accent-soft border border-accent/25 text-accent px-3 py-1.5">
                  <Flame className="w-4 h-4" />
                  <span className="font-mono text-sm font-semibold">
                    {dailyCounter?.currentStreak ?? 0}
                  </span>
                  <span className="text-[11px]">day streak</span>
                </div>
              </div>

              <div className="h-2 w-full rounded-full bg-surface-muted overflow-hidden">
                <div
                  className="h-full bg-accent rounded-full transition-all duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>

              {dailyCounter?.last7Days && (
                <div className="grid grid-cols-7 gap-1.5 pt-0.5">
                  {dailyCounter.last7Days.map((day) => {
                    const isToday = day.date === localDate;
                    return (
                      <div
                        key={day.date}
                        className={`flex flex-col items-center py-1.5 rounded-xl border text-[11px] font-mono ${
                          day.status === "complete"
                            ? "bg-accent text-white border-accent"
                            : day.status === "partial"
                              ? "bg-accent-soft text-accent border-accent/40"
                              : isToday
                                ? "bg-surface-muted text-foreground border-foreground/30"
                                : day.status === "rest"
                                  ? "bg-transparent text-muted/60 border-transparent"
                                  : "bg-surface-muted/50 text-muted border-border/60"
                        }`}
                      >
                        <span>{DAY_LABELS[day.dow]}</span>
                        <span className="mt-0.5 h-3 flex items-center">
                          {day.status === "complete" ? (
                            <Check className="w-3 h-3" />
                          ) : day.status === "partial" ? (
                            `${day.completedCount}/${day.dueCount}`
                          ) : day.status === "rest" ? (
                            "–"
                          ) : (
                            "·"
                          )}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* User's Activities */}
            {commitments.length === 0 ? (
              <div className="bg-surface border border-border rounded-2xl p-6 text-center space-y-3">
                <p className="text-sm font-semibold">No activities yet</p>
                <p className="text-xs text-muted leading-relaxed">
                  Choose from Resistance Training, Sunlight, Water, Steps,
                  Meditation, or create your own custom activity.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setEditingCommitment(null);
                    setModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full bg-foreground text-background text-xs font-medium px-4 py-2"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add your first activity
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                {commitments.map((c) => {
                  const log = todayLogs[c.id];
                  const isDueToday = (c.scheduled_days ?? []).includes(
                    todayDow
                  );
                  const isCompleted =
                    log?.status === "completed" || log?.status === "recovered";
                  const isRescheduled = log?.status === "rescheduled";
                  const isEditingThis = Boolean(editingLogIds[c.id]);
                  const isBusy = savingId === c.id;
                  const method: TrackingMethod =
                    c.tracking_method || "duration";
                  const stepInc = c.step_increment || 1;
                  const currentAmount =
                    log?.amount ?? Number(amountDrafts[c.id] || 0);
                  const target = c.daily_target ?? 0;
                  const amountPct =
                    target > 0
                      ? Math.min(100, Math.round((currentAmount / target) * 100))
                      : 0;

                  return (
                    <section
                      key={c.id}
                      className="bg-surface border border-border rounded-2xl p-4 space-y-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-3">
                          <div
                            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                              isCompleted
                                ? "bg-accent text-white"
                                : "bg-accent-soft text-accent"
                            }`}
                          >
                            <ActivityIcon type={c.activity_type} />
                          </div>
                          <div>
                            <h2 className="text-sm font-semibold leading-tight">
                              {c.title}
                            </h2>
                            <p className="text-[11px] text-muted mt-0.5">
                              {isDueToday ? "Scheduled today" : "Rest day"}
                              {method !== "checkbox" && target > 0
                                ? ` · Goal: ${target.toLocaleString()} ${c.target_unit || ""}`
                                : ""}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <span
                            className={`text-[11px] font-medium px-2 py-0.5 rounded-full ${
                              isCompleted
                                ? "bg-accent-soft text-accent"
                                : isRescheduled
                                  ? "bg-warn-soft text-warn"
                                  : isDueToday
                                    ? "bg-surface-muted text-foreground"
                                    : "bg-surface-muted/60 text-muted"
                            }`}
                          >
                            {isCompleted
                              ? "Done"
                              : isRescheduled
                                ? "Rescheduled"
                                : isDueToday
                                  ? "Due"
                                  : "Optional"}
                          </span>
                          <button
                            type="button"
                            aria-label={`Customize ${c.title}`}
                            onClick={() => {
                              setEditingCommitment(c);
                              setModalOpen(true);
                            }}
                            className="p-1.5 text-muted hover:text-foreground rounded-lg transition"
                          >
                            <Settings2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      {/* Adaptive Tracking Controls */}
                      {isCompleted && !isEditingThis ? (
                        <div className="rounded-xl bg-accent-soft/70 border border-accent/20 p-3 space-y-2">
                          <div className="flex items-center justify-between">
                            <p className="text-xs font-medium text-accent inline-flex items-center gap-1.5">
                              <CheckCircle2 className="w-4 h-4" />
                              Logged
                              {method === "duration" && log?.duration_minutes
                                ? ` · ${log.duration_minutes} ${c.target_unit || "min"}`
                                : (method === "quantity" ||
                                      method === "counter") &&
                                    log?.amount !== null &&
                                    log?.amount !== undefined
                                  ? ` · ${log.amount.toLocaleString()} ${c.target_unit || ""}`
                                  : ""}
                            </p>
                            <button
                              type="button"
                              onClick={() =>
                                setEditingLogIds((prev) => ({
                                  ...prev,
                                  [c.id]: true,
                                }))
                              }
                              className="text-[11px] text-accent underline underline-offset-2"
                            >
                              Edit
                            </button>
                          </div>

                          <button
                            type="button"
                            disabled={Boolean(sharedIds[c.id])}
                            onClick={() => void shareCheckin(c, log)}
                            className="w-full py-1.5 rounded-lg bg-surface border border-accent/25 text-accent text-xs font-medium inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
                          >
                            <Share2 className="w-3.5 h-3.5" />
                            {sharedIds[c.id]
                              ? "Posted check-in to feed"
                              : "Post check-in to circle feed"}
                          </button>
                        </div>
                      ) : method === "quantity" || method === "counter" ? (
                        <div className="space-y-2.5">
                          <div className="flex items-baseline justify-between">
                            <span className="font-mono text-base font-semibold">
                              {currentAmount.toLocaleString()}
                              <span className="text-xs font-normal text-muted ml-1">
                                / {target > 0 ? target.toLocaleString() : "—"}{" "}
                                {c.target_unit || ""}
                              </span>
                            </span>
                            {target > 0 && (
                              <span className="font-mono text-xs text-accent">
                                {amountPct}%
                              </span>
                            )}
                          </div>

                          {target > 0 && (
                            <div className="h-1.5 w-full rounded-full bg-surface-muted overflow-hidden">
                              <div
                                className="h-full bg-accent rounded-full transition-all"
                                style={{ width: `${amountPct}%` }}
                              />
                            </div>
                          )}

                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={isBusy || currentAmount <= 0}
                              onClick={() => void adjustAmount(c, -stepInc)}
                              className="px-3 py-2 rounded-xl border border-border bg-background text-xs font-mono font-medium inline-flex items-center gap-1 disabled:opacity-40 active:scale-95 transition"
                            >
                              <Minus className="w-3 h-3" />
                              {stepInc}
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void adjustAmount(c, stepInc)}
                              className="flex-1 py-2 rounded-xl bg-accent text-white text-xs font-mono font-medium inline-flex items-center justify-center gap-1 disabled:opacity-50 active:scale-95 transition"
                            >
                              {isBusy ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Plus className="w-3.5 h-3.5" />
                              )}
                              {stepInc} {c.target_unit || ""}
                            </button>
                            <input
                              type="number"
                              min={0}
                              step="any"
                              value={amountDrafts[c.id] ?? "0"}
                              onChange={(e) =>
                                setAmountDrafts((prev) => ({
                                  ...prev,
                                  [c.id]: e.target.value,
                                }))
                              }
                              onBlur={() => {
                                const parsed = Number.parseFloat(
                                  amountDrafts[c.id] ?? "0"
                                );
                                if (
                                  Number.isFinite(parsed) &&
                                  parsed !== currentAmount
                                ) {
                                  const nextStatus =
                                    target > 0 && parsed >= target
                                      ? "completed"
                                      : "in_progress";
                                  void saveActivityLog(c, nextStatus, {
                                    amount: Math.max(0, parsed),
                                  });
                                }
                              }}
                              aria-label={`Set ${c.title} value`}
                              className="w-20 text-right font-mono text-xs bg-surface-muted border border-border rounded-xl px-2.5 py-2"
                            />
                          </div>

                          <div className="flex items-center justify-between pt-0.5 text-[11px]">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                void saveActivityLog(c, "completed", {
                                  amount:
                                    currentAmount > 0
                                      ? currentAmount
                                      : target || 1,
                                })
                              }
                              className="text-accent font-medium hover:underline"
                            >
                              Mark complete
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                void saveActivityLog(c, "rescheduled")
                              }
                              className="text-muted hover:text-foreground"
                            >
                              Reschedule
                            </button>
                          </div>
                        </div>
                      ) : method === "duration" ? (
                        <div className="space-y-2.5">
                          <div className="flex items-center justify-between bg-surface-muted rounded-xl px-3 py-2">
                            <label
                              htmlFor={`dur-${c.id}`}
                              className="text-xs text-muted"
                            >
                              Duration ({c.target_unit || "min"})
                            </label>
                            <input
                              id={`dur-${c.id}`}
                              type="number"
                              min={1}
                              max={600}
                              value={durationDrafts[c.id] ?? ""}
                              onChange={(e) =>
                                setDurationDrafts((prev) => ({
                                  ...prev,
                                  [c.id]: e.target.value,
                                }))
                              }
                              className="w-20 text-right font-mono text-sm bg-surface border border-border rounded-lg px-2 py-1"
                            />
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => {
                                const parsed = Number.parseInt(
                                  durationDrafts[c.id] ?? "",
                                  10
                                );
                                void saveActivityLog(c, "completed", {
                                  durationMinutes: Number.isFinite(parsed)
                                    ? parsed
                                    : null,
                                });
                              }}
                              className="py-2 rounded-xl bg-accent text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 disabled:opacity-50 active:scale-[0.98] transition"
                            >
                              {isBusy && (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              )}
                              Log done
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                void saveActivityLog(c, "rescheduled")
                              }
                              className="py-2 rounded-xl border border-border bg-background text-foreground text-xs font-medium inline-flex items-center justify-center gap-1.5 disabled:opacity-50 active:scale-[0.98] transition"
                            >
                              <CalendarClock className="w-3.5 h-3.5" />
                              Reschedule
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void saveActivityLog(c, "completed")}
                            className="py-2 rounded-xl bg-accent text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 disabled:opacity-50 active:scale-[0.98] transition"
                          >
                            {isBusy ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Check className="w-3.5 h-3.5" />
                            )}
                            Mark done
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              void saveActivityLog(c, "rescheduled")
                            }
                            className="py-2 rounded-xl border border-border bg-background text-foreground text-xs font-medium inline-flex items-center justify-center gap-1.5 disabled:opacity-50 active:scale-[0.98] transition"
                          >
                            <CalendarClock className="w-3.5 h-3.5" />
                            Reschedule
                          </button>
                        </div>
                      )}
                    </section>
                  );
                })}
              </div>
            )}

            {/* Opt-in Friend Support Card */}
            <section className="bg-surface border border-border rounded-2xl p-4 space-y-3">
              <div className="flex items-center gap-2">
                <BellRing className="w-4 h-4 text-muted" />
                <h2 className="text-sm font-semibold">
                  Ask a friend to check in
                </h2>
              </div>
              <p className="text-xs text-muted leading-relaxed">
                Only friends you explicitly opt in on the Circle tab can receive
                a check-in prompt. Revoking permission immediately stops nudges.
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
                        onClick={() =>
                          void sendNudge(friend.id, friend.displayName)
                        }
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
          </>
        )}
      </div>

      {modalOpen && (
        <ActivityFormModal
          existingTypes={existingPresetTypes}
          editing={editingCommitment}
          onClose={() => setModalOpen(false)}
          onSaved={async () => {
            setAnalyticsRefreshKey((k) => k + 1);
            if (localDate) await loadToday(localDate);
          }}
        />
      )}
    </div>
  );
}

"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { AnimatePresence, motion } from "framer-motion";
import confetti from "canvas-confetti";
import {
  AlertTriangle,
  BarChart3,
  BellRing,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  Flame,
  Loader2,
  Lock,
  Minus,
  Plus,
  RotateCcw,
  Settings2,
  Share2,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { AuthGate } from "@/components/AuthGate";
import {
  ActivityFormModal,
  ActivityIcon,
  type EditableCommitment,
} from "@/components/ActivityFormModal";
import { PersonalAnalyticsPanel } from "@/components/PersonalAnalyticsPanel";
import { useLiveStreaks } from "@/components/LiveStreakProvider";
import {
  GRID_SPRING,
  OdometerNumber,
  StreakPill,
} from "@/components/UserIdentity";
import { playDailyCompleteChime, playHabitPop } from "@/lib/sound";
import { getCached, setCached } from "@/lib/client-cache";
import type { TrackingMethod } from "@/lib/activities";
import type { DailySummaryRow, UserStreakRow } from "@/lib/gamification";
import type { LiveStreakBadgeData } from "@/lib/live-streaks";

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

type Last7DayTile = {
  date: string;
  dow: number;
  requiredCoreCount: number;
  completedCoreCount: number;
  xpEarned: number;
  status:
    | "COMPLETED"
    | "RECOVERED"
    | "PARTIAL"
    | "REST_DAY"
    | "MISSED"
    | "PENDING";
};

type TodayPayload = {
  authenticated: boolean;
  userId?: string;
  localDate: string;
  yesterdayDate: string;
  commitments: EditableCommitment[];
  todayLogsByCommitment: Record<string, ActivityLog>;
  yesterdayLogsByCommitment: Record<string, ActivityLog>;
  todaySummary: DailySummaryRow;
  yesterdaySummary: DailySummaryRow | null;
  streak: UserStreakRow;
  graceWindowOpenForYesterday: boolean;
  canRescheduleStrengthThisWeek: boolean;
  canUseMonthlyForgotOverride: boolean;
  last7Days: Last7DayTile[];
  optedInFriends: {
    id: string;
    displayName: string;
    handle: string;
    liveStreak?: LiveStreakBadgeData;
  }[];
  liveStreaks?: Record<string, LiveStreakBadgeData>;
};

const emptySubscribe = () => () => {};

function getLocalIsoDate() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getLocalHour() {
  return new Date().getHours();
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

function fireGridConfetti() {
  try {
    confetti({
      particleCount: 75,
      spread: 68,
      startVelocity: 34,
      origin: { y: 0.62 },
      colors: [
        "#2563EB",
        "#3B82F6",
        "#60A5FA",
        "#FFFFFF",
        "#D4D4D8",
        "#0F1115",
      ],
      disableForReducedMotion: true,
    });
  } catch {
    // Ignore if canvas is unavailable
  }
}

export default function TodayPage() {
  const { hydrateStreaks, setLiveStreak, streaks: liveStreaksMap } =
    useLiveStreaks();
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
  const localHour = useSyncExternalStore(
    emptySubscribe,
    getLocalHour,
    () => 12
  );
  const todayDow = useSyncExternalStore(
    emptySubscribe,
    getLocalDayOfWeek,
    () => 1
  );

  const [tab, setTab] = useState<"daily" | "analytics">("daily");
  const [loggingYesterday, setLoggingYesterday] = useState(false);
  const cachedToday = getCached<TodayPayload>("today");
  const [loading, setLoading] = useState(!cachedToday);
  const [authenticated, setAuthenticated] = useState(
    Boolean(cachedToday?.authenticated)
  );
  const [userId, setUserId] = useState<string | null>(
    cachedToday?.userId ?? null
  );

  const [yesterdayDate, setYesterdayDate] = useState(
    cachedToday?.yesterdayDate ?? ""
  );
  const [commitments, setCommitments] = useState<EditableCommitment[]>(
    cachedToday?.commitments ?? []
  );
  const [todayLogs, setTodayLogs] = useState<Record<string, ActivityLog>>(
    cachedToday?.todayLogsByCommitment ?? {}
  );
  const [yesterdayLogs, setYesterdayLogs] = useState<
    Record<string, ActivityLog>
  >(cachedToday?.yesterdayLogsByCommitment ?? {});
  const [todaySummary, setTodaySummary] = useState<DailySummaryRow | null>(
    cachedToday?.todaySummary ?? null
  );
  const [yesterdaySummary, setYesterdaySummary] =
    useState<DailySummaryRow | null>(cachedToday?.yesterdaySummary ?? null);
  const [streak, setStreak] = useState<UserStreakRow | null>(
    cachedToday?.streak ?? null
  );
  const [graceOpen, setGraceOpen] = useState(
    Boolean(cachedToday?.graceWindowOpenForYesterday)
  );
  const [canRescheduleStrength, setCanRescheduleStrength] = useState(
    cachedToday?.canRescheduleStrengthThisWeek ?? true
  );
  const [canForgotOverride, setCanForgotOverride] = useState(
    cachedToday?.canUseMonthlyForgotOverride ?? true
  );
  const [last7Days, setLast7Days] = useState<Last7DayTile[]>(
    cachedToday?.last7Days ?? []
  );
  const [optedInFriends, setOptedInFriends] = useState<
    {
      id: string;
      displayName: string;
      handle: string;
      liveStreak?: LiveStreakBadgeData;
    }[]
  >(cachedToday?.optedInFriends ?? []);

  const [durationDrafts, setDurationDrafts] = useState<Record<string, string>>(
    {}
  );
  const [amountDrafts, setAmountDrafts] = useState<Record<string, string>>({});
  const [editingLogIds, setEditingLogIds] = useState<Record<string, boolean>>(
    {}
  );
  const [savingId, setSavingId] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [resettingAll, setResettingAll] = useState(false);
  const [recovering, setRecovering] = useState(false);
  const [sharedIds, setSharedIds] = useState<Record<string, boolean>>({});
  const [nudgeSentTo, setNudgeSentTo] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [infoNotice, setInfoNotice] = useState<string | null>(null);
  const [analyticsRefreshKey, setAnalyticsRefreshKey] = useState(0);

  // Instant Perfect Day / Milestone celebration banner + floating XP toast
  const [xpToast, setXpToast] = useState<{ id: number; label: string } | null>(
    null
  );
  const [celebration, setCelebration] = useState<{
    streakCount: number;
    milestone: number | null;
    shared: boolean;
  } | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingCommitment, setEditingCommitment] =
    useState<EditableCommitment | null>(null);

  const loadToday = useCallback(async (dateStr: string, hourVal: number) => {
    try {
      const qs = `?date=${encodeURIComponent(dateStr)}&hour=${hourVal}`;
      const res = await fetch(`/api/today${qs}`, { cache: "no-store" });
      const data = (await res.json()) as TodayPayload;
      if (!data.authenticated) {
        setAuthenticated(false);
        setLoading(false);
        return;
      }
      setCached("today", data);
      setAuthenticated(true);
      setUserId(data.userId ?? null);
      setYesterdayDate(data.yesterdayDate ?? "");
      setCommitments(data.commitments ?? []);
      setTodayLogs(data.todayLogsByCommitment ?? {});
      setYesterdayLogs(data.yesterdayLogsByCommitment ?? {});
      setTodaySummary(data.todaySummary ?? null);
      setYesterdaySummary(data.yesterdaySummary ?? null);
      setStreak(data.streak ?? null);
      setGraceOpen(Boolean(data.graceWindowOpenForYesterday));
      setCanRescheduleStrength(Boolean(data.canRescheduleStrengthThisWeek));
      setCanForgotOverride(Boolean(data.canUseMonthlyForgotOverride));
      setLast7Days(data.last7Days ?? []);
      setOptedInFriends(data.optedInFriends ?? []);
      if (data.liveStreaks) {
        hydrateStreaks(data.liveStreaks);
      }
      if (data.userId && data.streak) {
        setLiveStreak(data.userId, {
          currentStreak: data.streak.current_streak,
          todayStatus: data.streak.today_status ?? "PENDING",
        });
      }

      setDurationDrafts((prev) => {
        const next = { ...prev };
        for (const c of data.commitments ?? []) {
          const log = data.todayLogsByCommitment?.[c.id];
          if (log?.duration_minutes) {
            next[c.id] = String(log.duration_minutes);
          } else if (!next[c.id]) {
            next[c.id] = String(c.daily_target ?? 15);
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
  }, [hydrateStreaks, setLiveStreak]);

  useEffect(() => {
    if (localDate) {
      void loadToday(localDate, localHour);
    }
  }, [localDate, localHour, loadToday]);

  const activeDate =
    loggingYesterday && graceOpen && yesterdayDate ? yesterdayDate : localDate;
  const activeSummary =
    loggingYesterday && graceOpen && yesterdaySummary
      ? yesterdaySummary
      : todaySummary;
  const activeLogs =
    loggingYesterday && graceOpen ? yesterdayLogs : todayLogs;

  async function saveActivityLog(
    commitment: EditableCommitment,
    status: "in_progress" | "completed" | "rescheduled",
    overrides?: { durationMinutes?: number | null; amount?: number | null }
  ) {
    if (!localDate || !activeDate) return;
    setFeedback(null);

    // Snapshot for rollback if server rejects
    const prevTodayLogs = todayLogs;
    const prevYesterdayLogs = yesterdayLogs;
    const prevTodaySummary = todaySummary;
    const prevStreak = streak;
    const prevLast7Days = last7Days;

    const isYesterdayTarget = loggingYesterday && graceOpen;
    const existingLog = activeLogs[commitment.id];
    const wasDone =
      existingLog?.status === "completed" ||
      existingLog?.status === "recovered";

    const lockedTarget =
      activeSummary?.locked_targets?.[commitment.id] ??
      commitment.daily_target ??
      0;
    const nextAmount =
      overrides?.amount !== undefined ? overrides.amount : (existingLog?.amount ?? null);
    const optimisticStatus =
      status === "in_progress" &&
      nextAmount !== null &&
      lockedTarget > 0 &&
      nextAmount >= lockedTarget
        ? "completed"
        : status;
    const willBeDone = optimisticStatus === "completed";

    // 1. INSTANT 0ms Optimistic UI update (card, progress bar, Grid Fill tile, streak, XP, sound)
    const optimisticLog: ActivityLog = {
      id: existingLog?.id ?? `temp-${commitment.id}`,
      commitment_id: commitment.id,
      local_date: activeDate,
      status: optimisticStatus,
      originally_missed: existingLog?.originally_missed ?? false,
      duration_minutes:
        overrides?.durationMinutes !== undefined
          ? overrides.durationMinutes
          : (existingLog?.duration_minutes ?? null),
      amount: nextAmount,
      notes: existingLog?.notes ?? null,
    };

    if (isYesterdayTarget) {
      setYesterdayLogs((prev) => ({ ...prev, [commitment.id]: optimisticLog }));
    } else {
      setTodayLogs((prev) => ({ ...prev, [commitment.id]: optimisticLog }));
    }
    setEditingLogIds((prev) => ({ ...prev, [commitment.id]: false }));

    let optimisticPerfectTriggered = false;
    if (!isYesterdayTarget && prevTodaySummary && prevStreak) {
      const isCore = (prevTodaySummary.locked_core_ids ?? []).includes(
        commitment.id
      );
      const deltaCore = isCore ? (willBeDone ? 1 : 0) - (wasDone ? 1 : 0) : 0;
      const deltaBonus = !isCore ? (willBeDone ? 1 : 0) - (wasDone ? 1 : 0) : 0;
      const nextCompletedCore = Math.max(
        0,
        prevTodaySummary.completed_core_count + deltaCore
      );
      const nextCompletedBonus = Math.max(
        0,
        prevTodaySummary.completed_bonus_count + deltaBonus
      );
      const nowPerfect =
        prevTodaySummary.required_core_count > 0 &&
        nextCompletedCore >= prevTodaySummary.required_core_count;
      const wasPerfect = prevTodaySummary.status === "COMPLETED";

      const nextXp =
        nextCompletedCore * 10 +
        nextCompletedBonus * 5 +
        (nowPerfect ? 25 : 0);
      const nextStatus =
        prevTodaySummary.required_core_count === 0
          ? "REST_DAY"
          : nowPerfect
            ? "COMPLETED"
            : "PENDING";

      setTodaySummary({
        ...prevTodaySummary,
        completed_core_count: nextCompletedCore,
        completed_bonus_count: nextCompletedBonus,
        xp_earned: nextXp,
        status: nextStatus,
      });

      const xpDiff = nextXp - prevTodaySummary.xp_earned;
      let nextStreakVal = prevStreak.current_streak;
      let nextTodayStatus = prevStreak.today_status;

      if (nowPerfect && !wasPerfect && prevStreak.last_completed_date !== localDate) {
        nextStreakVal += 1;
        nextTodayStatus = "COMPLETED";
        optimisticPerfectTriggered = true;
      } else if (!nowPerfect && wasPerfect && prevStreak.last_completed_date === localDate) {
        nextStreakVal = Math.max(0, nextStreakVal - 1);
        nextTodayStatus = "PENDING";
      }

      setStreak({
        ...prevStreak,
        current_streak: nextStreakVal,
        longest_streak: Math.max(prevStreak.longest_streak, nextStreakVal),
        total_xp: Math.max(0, prevStreak.total_xp + xpDiff),
        today_status: nextTodayStatus,
      });

      if (userId) {
        setLiveStreak(userId, {
          currentStreak: nextStreakVal,
          todayStatus: nextTodayStatus,
        });
      }

      if (optimisticPerfectTriggered) {
        playDailyCompleteChime();
        fireGridConfetti();
        setXpToast((prev) => ({
          id: (prev?.id ?? 0) + 1,
          label: "+25 XP Perfect Day!",
        }));
      } else if (willBeDone && !wasDone) {
        playHabitPop();
        setXpToast((prev) => ({
          id: (prev?.id ?? 0) + 1,
          label: `+${commitment.tier === "CORE" ? 10 : 5} XP`,
        }));
      }
    }

    // 2. Sync with server (returns full authoritative Today state — NO second GET /api/today!)
    try {
      const res = await fetch("/api/activity-logs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          commitmentId: commitment.id,
          localDate: activeDate,
          currentLocalDate: localDate,
          localHour,
          status,
          durationMinutes: overrides?.durationMinutes ?? null,
          amount: overrides?.amount ?? null,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        justCompletedDay?: boolean;
        milestoneHit?: number | null;
        todaySummary?: DailySummaryRow;
        yesterdaySummary?: DailySummaryRow | null;
        streak?: UserStreakRow;
        last7Days?: Last7DayTile[];
        todayLogsByCommitment?: Record<string, ActivityLog>;
        yesterdayLogsByCommitment?: Record<string, ActivityLog>;
        graceWindowOpenForYesterday?: boolean;
        canRescheduleStrengthThisWeek?: boolean;
        canUseMonthlyForgotOverride?: boolean;
      };

      if (!res.ok) {
        setFeedback(data.error || "Could not save activity log.");
        setTodayLogs(prevTodayLogs);
        setYesterdayLogs(prevYesterdayLogs);
        setTodaySummary(prevTodaySummary);
        setStreak(prevStreak);
        setLast7Days(prevLast7Days);
        if (userId && prevStreak) {
          setLiveStreak(userId, {
            currentStreak: prevStreak.current_streak,
            todayStatus: prevStreak.today_status ?? "PENDING",
          });
        }
        return;
      }

      // Reconcile seamlessly with authoritative server state
      if (data.todayLogsByCommitment) setTodayLogs(data.todayLogsByCommitment);
      if (data.yesterdayLogsByCommitment)
        setYesterdayLogs(data.yesterdayLogsByCommitment);
      if (data.todaySummary) setTodaySummary(data.todaySummary);
      if (data.yesterdaySummary !== undefined)
        setYesterdaySummary(data.yesterdaySummary);
      if (data.streak) {
        setStreak(data.streak);
        if (userId) {
          setLiveStreak(userId, {
            currentStreak: data.streak.current_streak,
            todayStatus: data.streak.today_status ?? "PENDING",
          });
        }
      }
      if (data.last7Days) setLast7Days(data.last7Days);
      if (typeof data.graceWindowOpenForYesterday === "boolean")
        setGraceOpen(data.graceWindowOpenForYesterday);
      if (typeof data.canRescheduleStrengthThisWeek === "boolean")
        setCanRescheduleStrength(data.canRescheduleStrengthThisWeek);
      if (typeof data.canUseMonthlyForgotOverride === "boolean")
        setCanForgotOverride(data.canUseMonthlyForgotOverride);

      // Update client cache so switching tabs reflects the new log immediately
      const prevCache = getCached<TodayPayload>("today");
      if (prevCache && data.todaySummary && data.streak) {
        setCached("today", {
          ...prevCache,
          todaySummary: data.todaySummary,
          yesterdaySummary: data.yesterdaySummary ?? prevCache.yesterdaySummary,
          streak: data.streak,
          last7Days: data.last7Days ?? prevCache.last7Days,
          todayLogsByCommitment:
            data.todayLogsByCommitment ?? prevCache.todayLogsByCommitment,
          yesterdayLogsByCommitment:
            data.yesterdayLogsByCommitment ??
            prevCache.yesterdayLogsByCommitment,
        });
      }

      setAnalyticsRefreshKey((k) => k + 1);

      if (data.justCompletedDay) {
        if (!optimisticPerfectTriggered) {
          playDailyCompleteChime();
          fireGridConfetti();
          setXpToast((prev) => ({
            id: (prev?.id ?? 0) + 1,
            label: "+25 XP Perfect Day!",
          }));
        }
        setCelebration({
          streakCount: data.streak?.current_streak ?? 1,
          milestone: data.milestoneHit ?? null,
          shared: false,
        });
      }
    } catch {
      setFeedback("Network error while saving log.");
      setTodayLogs(prevTodayLogs);
      setYesterdayLogs(prevYesterdayLogs);
      setTodaySummary(prevTodaySummary);
      setStreak(prevStreak);
      setLast7Days(prevLast7Days);
    }
  }

  async function rescheduleStrength(commitment: EditableCommitment) {
    if (!localDate) return;
    setSavingId(commitment.id);
    setFeedback(null);
    setInfoNotice(null);
    try {
      const res = await fetch("/api/commitments/reschedule", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          commitmentId: commitment.id,
          localDate,
          localHour,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        rescheduledTo?: string;
      };
      if (!res.ok) {
        setFeedback(data.error || "Could not reschedule workout.");
      } else {
        setInfoNotice(
          `Moved Strength Training to tomorrow (${data.rescheduledTo}). Weekly reschedule used.`
        );
        setAnalyticsRefreshKey((k) => k + 1);
        await loadToday(localDate, localHour);
      }
    } finally {
      setSavingId(null);
    }
  }

  async function applyRecovery(mode: "forgot_override" | "recovery") {
    if (!localDate) return;
    setRecovering(true);
    setFeedback(null);
    setInfoNotice(null);
    try {
      const res = await fetch("/api/streaks/recover", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode, localDate, localHour }),
      });
      const data = (await res.json()) as {
        error?: string;
        recoveredDate?: string;
      };
      if (!res.ok) {
        setFeedback(data.error || "Could not recover streak.");
      } else {
        setInfoNotice(
          `Streak restored! ${data.recoveredDate} is honestly marked as RECOVERED in your Grid history.`
        );
        setAnalyticsRefreshKey((k) => k + 1);
        await loadToday(localDate, localHour);
      }
    } finally {
      setRecovering(false);
    }
  }

  async function adjustAmount(commitment: EditableCommitment, delta: number) {
    const existingLog = activeLogs[commitment.id];
    const current =
      existingLog?.amount ?? Number(amountDrafts[commitment.id] || 0);
    const nextAmount = Math.max(0, Math.round((current + delta) * 100) / 100);
    setAmountDrafts((prev) => ({
      ...prev,
      [commitment.id]: String(nextAmount),
    }));

    const lockedTarget =
      activeSummary?.locked_targets?.[commitment.id] ??
      commitment.daily_target ??
      0;
    const status =
      lockedTarget > 0 && nextAmount >= lockedTarget
        ? "completed"
        : "in_progress";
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
      summary =
        `Completed ${commitment.title} (${log.amount.toLocaleString()} ${commitment.target_unit || ""}).`.trim();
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

  async function sharePerfectDay() {
    if (!celebration) return;
    const caption = celebration.milestone
      ? `Hit a ${celebration.milestone}-day streak on Grid! Completed all core commitments today.`
      : `Perfect Day on Grid (${celebration.streakCount}-day streak). Completed all core commitments today.`;

    const formData = new FormData();
    formData.append("kind", "checkin");
    formData.append("caption", caption);
    const res = await fetch("/api/posts", { method: "POST", body: formData });
    if (res.ok) {
      setCelebration((prev) => (prev ? { ...prev, shared: true } : null));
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

  async function removeActivity(c: EditableCommitment) {
    if (!localDate) return;
    const force = c.pending_changes?.active === false;
    const confirmed = window.confirm(
      force
        ? `Remove "${c.title}" immediately? If you have an active streak, removing an established Core habit resets it. Past analytics stay preserved.`
        : `Remove "${c.title}" from Today? Past analytics stay preserved.`
    );
    if (!confirmed) return;

    setRemovingId(c.id);
    setFeedback(null);
    setInfoNotice(null);
    try {
      const qs = `?date=${encodeURIComponent(localDate)}${force ? "&force=1" : ""}`;
      const res = await fetch(`/api/commitments/${c.id}${qs}`, {
        method: "DELETE",
      });
      const data = (await res.json()) as { error?: string; message?: string };
      if (!res.ok) {
        setFeedback(data.error || "Could not remove activity.");
      } else {
        if (data.message) setInfoNotice(data.message);
        setAnalyticsRefreshKey((k) => k + 1);
        await loadToday(localDate, localHour);
      }
    } finally {
      setRemovingId(null);
    }
  }

  async function resetAllActivities() {
    if (!localDate) return;
    const confirmed = window.confirm(
      "Reset and clear ALL active Core & Bonus activities? Your current streak will reset to 0, while past logs remain in Analytics."
    );
    if (!confirmed) return;

    setResettingAll(true);
    setFeedback(null);
    setInfoNotice(null);
    try {
      const res = await fetch("/api/commitments/reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ localDate }),
      });
      const data = (await res.json()) as { error?: string; message?: string };
      if (!res.ok) {
        setFeedback(data.error || "Could not reset activities.");
      } else {
        setCelebration(null);
        setInfoNotice(
          data.message ||
            "All activities cleared. Tap + Activity to start fresh."
        );
        setAnalyticsRefreshKey((k) => k + 1);
        await loadToday(localDate, localHour);
      }
    } finally {
      setResettingAll(false);
    }
  }

  if (loading) {
    return (
      <div className="flex-1 flex items-center justify-center py-20 text-xs text-muted gap-2">
        <Loader2 className="w-4 h-4 animate-spin text-grid-blue" />
        Loading today&apos;s checklist...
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
  const activeCustomCount = commitments.filter(
    (c) => c.activity_type === "custom"
  ).length;
  const coreCommitments = commitments.filter((c) => c.tier === "CORE");
  const bonusCommitments = commitments.filter((c) => c.tier === "BONUS");
  const lockedCoreSet = new Set(activeSummary?.locked_core_ids ?? []);

  const requiredN = activeSummary?.required_core_count ?? 0;
  const completedN = activeSummary?.completed_core_count ?? 0;
  const completionPct =
    requiredN > 0 ? Math.min(100, Math.round((completedN / requiredN) * 100)) : 0;
  const isPerfectDay = activeSummary?.status === "COMPLETED";
  const isRestDay = activeSummary?.status === "REST_DAY";
  const isAtRisk = streak?.streak_state === "FROZEN_AT_RISK";

  function renderActivityCard(c: EditableCommitment) {
    const log = activeLogs[c.id];
    const isFutureStart = Boolean(
      c.effective_from_date && c.effective_from_date > activeDate
    );
    const isLockedForDay = lockedCoreSet.has(c.id);
    const isScheduledToday =
      isLockedForDay ||
      (!isFutureStart && (c.scheduled_days ?? []).includes(todayDow));
    const isCompleted =
      log?.status === "completed" || log?.status === "recovered";
    const isRescheduled = log?.status === "rescheduled";
    const isEditingThis = Boolean(editingLogIds[c.id]);
    const isBusy = savingId === c.id;
    const method: TrackingMethod = c.tracking_method || "checkbox";
    const stepInc = c.step_increment || 1;
    const lockedTarget =
      activeSummary?.locked_targets?.[c.id] ?? c.daily_target ?? 0;
    const currentAmount = log?.amount ?? Number(amountDrafts[c.id] || 0);
    const amountPct =
      lockedTarget > 0
        ? Math.min(100, Math.round((currentAmount / lockedTarget) * 100))
        : 0;
    const isStrength = c.activity_type === "resistance_training";

    return (
      <motion.section
        key={c.id}
        layout
        transition={GRID_SPRING}
        className={`duo-card p-4 space-y-3 transition-colors ${
          isCompleted ? "!border-grid-blue/50" : ""
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-3">
            <motion.div
              key={isCompleted ? "done" : "todo"}
              initial={{ scale: 0.82 }}
              animate={{ scale: 1 }}
              transition={GRID_SPRING}
              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                isCompleted
                  ? "bg-grid-blue text-white"
                  : c.tier === "CORE"
                    ? "bg-grid-blue-soft text-grid-blue"
                    : "bg-surface-muted text-foreground"
              }`}
            >
              <ActivityIcon type={c.activity_type} />
            </motion.div>
            <div>
              <h3 className="text-sm font-semibold leading-tight flex items-center gap-1.5">
                <span>{c.title}</span>
                <span className="font-mono text-[10px] font-medium text-muted">
                  +{c.tier === "CORE" ? 10 : 5} XP
                </span>
              </h3>
              <p className="text-[11px] text-muted mt-0.5">
                {isFutureStart
                  ? `Starts ${c.effective_from_date}`
                  : isLockedForDay
                    ? "Core · Locked today"
                    : isScheduledToday
                      ? c.tier === "BONUS"
                        ? "Bonus · Optional"
                        : "Scheduled today"
                      : "Rest day"}
                {method !== "checkbox" && lockedTarget > 0
                  ? ` · Goal: ${lockedTarget.toLocaleString()} ${c.target_unit || ""}`
                  : ""}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <span
              className={`text-[11px] font-medium px-2 py-0.5 rounded-full ${
                isCompleted
                  ? "bg-grid-blue-soft text-grid-blue"
                  : isRescheduled
                    ? "bg-warn-soft text-warn"
                    : isLockedForDay
                      ? "bg-surface-muted text-foreground"
                      : "bg-surface-muted/60 text-muted"
              }`}
            >
              {isCompleted
                ? "Done"
                : isRescheduled
                  ? "Moved to tomorrow"
                  : isLockedForDay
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
            <button
              type="button"
              disabled={removingId === c.id}
              aria-label={`Remove ${c.title}`}
              title={`Remove ${c.title}`}
              onClick={() => void removeActivity(c)}
              className="p-1.5 text-muted hover:text-red-600 disabled:opacity-40 rounded-lg transition"
            >
              {removingId === c.id ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Trash2 className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>

        {/* Pending T+1 Lock Change Badge */}
        {c.pending_changes && (
          <div className="flex items-center gap-1.5 text-[11px] text-warn bg-warn-soft rounded-xl px-3 py-1.5">
            <Lock className="w-3 h-3 shrink-0" />
            <span>
              T+1 Lock: {c.pending_changes.active === false ? "Removal" : "Edit"}{" "}
              takes effect on {c.pending_changes.effective_date}
            </span>
          </div>
        )}

        {isCompleted && !isEditingThis ? (
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 4 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={GRID_SPRING}
            className="rounded-xl bg-grid-blue-soft/60 border border-grid-blue/25 p-3 space-y-2"
          >
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-grid-blue inline-flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" />
                Completed
                {method === "duration" && log?.duration_minutes
                  ? ` · ${log.duration_minutes} ${c.target_unit || "min"}`
                  : (method === "quantity" || method === "counter") &&
                      log?.amount !== null &&
                      log?.amount !== undefined
                    ? ` · ${log.amount.toLocaleString()} ${c.target_unit || ""}`
                    : ""}
              </p>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() =>
                    setEditingLogIds((prev) => ({ ...prev, [c.id]: true }))
                  }
                  className="text-[11px] text-grid-blue underline underline-offset-2"
                >
                  Edit
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => {
                    setAmountDrafts((prev) => ({ ...prev, [c.id]: "0" }));
                    void saveActivityLog(c, "in_progress", {
                      durationMinutes: null,
                      amount:
                        method === "quantity" || method === "counter"
                          ? 0
                          : null,
                    });
                  }}
                  className="text-[11px] text-muted hover:text-foreground underline underline-offset-2 disabled:opacity-40"
                >
                  Undo
                </button>
              </div>
            </div>

            <button
              type="button"
              disabled={Boolean(sharedIds[c.id])}
              onClick={() => void shareCheckin(c, log)}
              className="w-full py-1.5 rounded-lg bg-surface border border-grid-blue/25 text-grid-blue text-xs font-medium inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
            >
              <Share2 className="w-3.5 h-3.5" />
              {sharedIds[c.id]
                ? "Shared to your Grid"
                : "Share check-in to your Grid?"}
            </button>
          </motion.div>
        ) : method === "quantity" || method === "counter" ? (
          <div className="space-y-2.5">
            <div className="flex items-baseline justify-between">
              <span className="font-mono text-base font-semibold">
                {currentAmount.toLocaleString()}
                <span className="text-xs font-normal text-muted ml-1">
                  / {lockedTarget > 0 ? lockedTarget.toLocaleString() : "—"}{" "}
                  {c.target_unit || ""}
                </span>
              </span>
              {lockedTarget > 0 && (
                <span className="font-mono text-xs text-grid-blue">
                  {amountPct}%
                </span>
              )}
            </div>

            {lockedTarget > 0 && (
              <div className="duo-bar-track !h-2.5">
                <div
                  className="duo-bar-fill"
                  style={{ width: `${amountPct}%` }}
                />
              </div>
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={isBusy || currentAmount <= 0}
                onClick={() => void adjustAmount(c, -stepInc)}
                className="duo-btn-outline px-3 py-2 text-xs font-mono inline-flex items-center gap-1 disabled:opacity-40"
              >
                <Minus className="w-3 h-3" />
                {stepInc}
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void adjustAmount(c, stepInc)}
                className="duo-btn-blue flex-1 py-2 text-xs font-mono inline-flex items-center justify-center gap-1 disabled:opacity-50"
              >
                {isBusy ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Plus className="w-3.5 h-3.5" strokeWidth={2.5} />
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
                  const parsed = Number.parseFloat(amountDrafts[c.id] ?? "0");
                  if (Number.isFinite(parsed) && parsed !== currentAmount) {
                    const nextStatus =
                      lockedTarget > 0 && parsed >= lockedTarget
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
                      currentAmount >= lockedTarget
                        ? currentAmount
                        : lockedTarget || 1,
                  })
                }
                className="text-grid-blue font-medium hover:underline"
              >
                Complete goal ({lockedTarget || 1} {c.target_unit || ""})
              </button>
            </div>
          </div>
        ) : method === "duration" ? (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between bg-surface-muted rounded-xl px-3 py-2">
              <label htmlFor={`dur-${c.id}`} className="text-xs text-muted">
                Logged ({c.target_unit || "min"})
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

            <div className="flex gap-2">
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
                      : lockedTarget || null,
                  });
                }}
                className="duo-btn-blue flex-1 py-2.5 text-xs uppercase tracking-wide inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                {isBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Log done
              </button>
              {isStrength && isLockedForDay && !loggingYesterday && (
                <button
                  type="button"
                  disabled={isBusy || !canRescheduleStrength}
                  onClick={() => void rescheduleStrength(c)}
                  className="duo-btn-outline px-3 py-2 text-xs inline-flex items-center justify-center gap-1 disabled:opacity-40"
                >
                  <CalendarClock className="w-3.5 h-3.5" />
                  {canRescheduleStrength ? "Move +1d" : "Used 1/wk"}
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="flex gap-2">
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void saveActivityLog(c, "completed")}
              className="duo-btn-blue flex-1 py-2.5 text-xs uppercase tracking-wide inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
            >
              {isBusy ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Check className="w-4 h-4" strokeWidth={2.75} />
              )}
              Mark done
            </button>
            {isStrength && isLockedForDay && !loggingYesterday && (
              <button
                type="button"
                disabled={isBusy || !canRescheduleStrength}
                onClick={() => void rescheduleStrength(c)}
                className="duo-btn-outline px-3 py-2 text-xs inline-flex items-center justify-center gap-1 disabled:opacity-40"
              >
                <CalendarClock className="w-3.5 h-3.5" />
                {canRescheduleStrength ? "Move +1d (1/wk)" : "1/wk used"}
              </button>
            )}
          </div>
        )}
      </motion.section>
    );
  }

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
            className="duo-btn-dark inline-flex items-center gap-1.5 text-xs px-3.5 py-2"
          >
            <Plus className="w-3.5 h-3.5" strokeWidth={2.5} />
            Activity
          </button>
        </div>

        {/* Daily vs Personal Analytics switcher (Spring sliding pill) */}
        <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-surface-muted border border-border">
          <button
            type="button"
            onClick={() => setTab("daily")}
            className={`relative py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              tab === "daily"
                ? "text-foreground"
                : "text-muted hover:text-foreground"
            }`}
          >
            {tab === "daily" && (
              <motion.span
                layoutId="today-tab-pill"
                transition={GRID_SPRING}
                className="absolute inset-0 rounded-lg bg-surface border border-border shadow-xs"
              />
            )}
            <span className="relative z-10">Daily Counter</span>
          </button>
          <button
            type="button"
            onClick={() => setTab("analytics")}
            className={`relative py-1.5 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
              tab === "analytics"
                ? "text-foreground"
                : "text-muted hover:text-foreground"
            }`}
          >
            {tab === "analytics" && (
              <motion.span
                layoutId="today-tab-pill"
                transition={GRID_SPRING}
                className="absolute inset-0 rounded-lg bg-surface border border-border shadow-xs"
              />
            )}
            <span className="relative z-10 inline-flex items-center gap-1.5">
              <BarChart3 className="w-3.5 h-3.5" />
              Analytics
            </span>
          </button>
        </div>
      </header>

      <div className="px-4 py-4 space-y-4">
        {feedback && (
          <p className="text-xs text-red-700 bg-red-50 border border-red-200 dark:bg-red-950/40 dark:border-red-900/60 dark:text-red-300 rounded-xl p-3">
            {feedback}
          </p>
        )}

        {infoNotice && (
          <div className="flex items-start justify-between gap-2 text-xs text-grid-blue bg-grid-blue-soft border border-grid-blue/30 rounded-xl p-3">
            <span>{infoNotice}</span>
            <button
              type="button"
              onClick={() => setInfoNotice(null)}
              aria-label="Dismiss"
              className="shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {tab === "analytics" ? (
          <PersonalAnalyticsPanel
            localDate={localDate}
            refreshKey={analyticsRefreshKey}
          />
        ) : (
          <>
            {/* Instant Perfect Day / Milestone Social Prompt (Spec §4.4) */}
            {celebration && (
              <section className="bg-grid-blue text-white rounded-2xl p-4 space-y-3 shadow-md">
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-0.5">
                    <p className="text-xs font-mono uppercase tracking-wider text-white/80">
                      {celebration.milestone
                        ? `${celebration.milestone}-Day Milestone`
                        : "Perfect Day · +25 XP Bonus"}
                    </p>
                    <h2 className="text-base font-semibold">
                      {celebration.streakCount}-day streak locked in!
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setCelebration(null)}
                    aria-label="Dismiss celebration"
                    className="p-1 rounded-lg hover:bg-white/15"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <button
                  type="button"
                  disabled={celebration.shared}
                  onClick={() => void sharePerfectDay()}
                  className="w-full py-2 rounded-xl bg-white text-grid-blue text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-75"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  {celebration.shared
                    ? "Shared to your Grid!"
                    : "Share check-in to your Grid?"}
                </button>
              </section>
            )}

            {/* 2-Hour Late-Night Grace Window Banner (00:00 - 02:00 Local Time) */}
            {graceOpen && (
              <section className="bg-warn-soft border border-warn/30 rounded-2xl p-3.5 flex items-center justify-between gap-3">
                <div className="flex items-start gap-2.5 text-xs text-warn">
                  <Clock className="w-4 h-4 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold">
                      Late-night grace window (until 2:00 AM)
                    </p>
                    <p className="opacity-90">
                      Forgot to log before midnight? Finish {yesterdayDate}{" "}
                      before rollover locks.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setLoggingYesterday((v) => !v)}
                  className="shrink-0 text-[11px] font-semibold bg-surface border border-warn/30 text-warn px-2.5 py-1.5 rounded-lg"
                >
                  {loggingYesterday ? "Switch to Today" : "Log Yesterday"}
                </button>
              </section>
            )}

            {/* 24-Hour Frozen Streak Recovery Card (Spec §4.3) */}
            {isAtRisk && streak?.at_risk_date && (
              <section className="bg-surface border-2 border-warn/50 rounded-2xl p-4 space-y-3">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="w-5 h-5 text-warn shrink-0 mt-0.5" />
                  <div>
                    <h2 className="text-sm font-semibold text-foreground">
                      {streak.current_streak}-day streak frozen (24h window)
                    </h2>
                    <p className="text-xs text-muted leading-relaxed mt-0.5">
                      You missed {streak.at_risk_date}. Recover it within 24
                      hours to protect your streak—your Grid history will
                      honestly show a{" "}
                      <strong className="text-foreground">RECOVERED</strong>{" "}
                      badge.
                    </p>
                  </div>
                </div>

                <div className="flex flex-col gap-2">
                  {canForgotOverride && (
                    <button
                      type="button"
                      disabled={recovering}
                      onClick={() => void applyRecovery("forgot_override")}
                      className="w-full py-2.5 rounded-xl bg-grid-blue text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                    >
                      <ShieldCheck className="w-4 h-4" />
                      Use monthly &quot;Forgot to log&quot; override (Free ·
                      1/mo)
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={recovering}
                    onClick={() => void applyRecovery("recovery")}
                    className="duo-btn-outline w-full py-2.5 text-xs inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                  >
                    <ShieldCheck className="w-4 h-4 text-grid-blue" />
                    Apply Streak Recovery (Free)
                  </button>
                </div>
              </section>
            )}

            {/* The "Grid Fill" Daily Counter Card */}
            <section className="duo-card p-4 space-y-3.5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3.5">
                {/* Proportional Grid Fill Tile (snaps to solid Grid Blue at 100%) */}
                  <motion.div
                    key={isPerfectDay ? "perfect" : `fill-${completedN}`}
                    initial={{ scale: 0.9 }}
                    animate={{ scale: 1 }}
                    transition={GRID_SPRING}
                    className={`w-14 h-14 rounded-2xl border-2 p-1.5 flex flex-col justify-end overflow-hidden transition-colors ${
                      isPerfectDay
                        ? "bg-grid-blue border-grid-blue shadow-[0_0_20px_rgba(37,99,235,0.38)]"
                        : isRestDay
                          ? "bg-transparent border-dashed border-border items-center justify-center"
                          : "bg-surface-muted border-border"
                    }`}
                  >
                    {isPerfectDay ? (
                      <div className="w-full h-full flex items-center justify-center text-white">
                        <Check className="w-7 h-7" strokeWidth={2.75} />
                      </div>
                    ) : isRestDay ? (
                      <span className="text-[10px] font-mono text-muted">
                        REST
                      </span>
                    ) : (
                      <div className="w-full h-full flex flex-col-reverse gap-1">
                        {Array.from({ length: Math.max(1, requiredN) }).map(
                          (_, idx) => (
                            <div
                              key={idx}
                              className={`flex-1 rounded-sm transition-all duration-300 ${
                                idx < completedN
                                  ? "bg-grid-blue"
                                  : "bg-border/60"
                              }`}
                            />
                          )
                        )}
                      </div>
                    )}
                  </motion.div>

                  <div>
                    <p className="text-[11px] font-medium uppercase tracking-wider text-muted">
                      {loggingYesterday
                        ? `Grace Window · ${yesterdayDate}`
                        : isRestDay
                          ? "Scheduled Rest Day"
                          : "Daily Grid Counter"}
                    </p>
                    <p className="text-xl font-semibold font-mono mt-0.5">
                      {isRestDay ? (
                        "Rest Day"
                      ) : (
                        <>
                          {completedN} / {requiredN}
                          <span className="text-xs font-sans font-normal text-muted ml-1.5">
                            core ({completionPct}%)
                          </span>
                        </>
                      )}
                    </p>
                    <p className="text-[11px] text-grid-blue font-mono mt-0.5 inline-flex items-center gap-1">
                      <Sparkles className="w-3 h-3" />+
                      {activeSummary?.xp_earned ?? 0} XP today ·{" "}
                      {(streak?.total_xp ?? 0).toLocaleString()} total
                    </p>
                  </div>
                </div>

                {/* Streak Pill with Odometer Counter */}
                <div
                  className={`flex flex-col items-end gap-0.5 rounded-2xl border-2 border-b-4 px-3 py-2 ${
                    isAtRisk
                      ? "bg-warn-soft border-warn/40 text-warn"
                      : isPerfectDay
                        ? "bg-grid-blue border-[#1d4ed8] text-white"
                        : "bg-grid-blue-soft border-grid-blue/30 text-grid-blue"
                  }`}
                >
                  <span className="inline-flex items-center gap-1 font-mono text-base font-bold leading-none">
                    <Flame className="w-4 h-4" />
                    <OdometerNumber value={streak?.current_streak ?? 0} />
                  </span>
                  <span className="text-[10px] font-semibold">
                    {isAtRisk ? "At risk" : "day streak"}
                  </span>
                </div>
              </div>

              {/* Glossy Duolingo-style Daily Progress Bar */}
              {!isRestDay && (
                <div className="duo-bar-track">
                  <div
                    className="duo-bar-fill"
                    style={{ width: `${completionPct}%` }}
                  />
                </div>
              )}

              {/* 7-Day Honest History Strip */}
              {last7Days.length > 0 && (
                <div className="grid grid-cols-7 gap-1.5 pt-1 border-t border-border/60">
                  {last7Days.map((day) => {
                    const isToday = day.date === localDate;
                    const tileClass =
                      day.status === "COMPLETED" || day.status === "RECOVERED"
                        ? "bg-grid-blue text-white border-grid-blue"
                        : day.status === "PARTIAL"
                          ? "bg-muted/25 text-foreground border-muted/40"
                          : day.status === "REST_DAY"
                            ? "bg-transparent text-muted border-dashed border-border"
                            : isToday
                              ? "bg-surface-muted text-foreground border-foreground/40"
                              : "bg-surface-muted/60 text-muted border-border/70";
                    return (
                      <div
                        key={day.date}
                        className={`flex flex-col items-center py-1.5 rounded-xl border text-[11px] font-mono ${tileClass}`}
                      >
                        <span>{DAY_LABELS[day.dow]}</span>
                        <span className="mt-0.5 h-3.5 flex items-center">
                          {day.status === "COMPLETED" ? (
                            <Check className="w-3 h-3" />
                          ) : day.status === "RECOVERED" ? (
                            <ShieldCheck className="w-3 h-3" />
                          ) : day.status === "PARTIAL" ? (
                            `${day.completedCoreCount}/${day.requiredCoreCount}`
                          ) : day.status === "REST_DAY" ? (
                            "•"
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

            {/* Guided Commitment Prompt when fewer than 2 CORE activities enabled */}
            {coreCommitments.length < 2 && (
              <div className="rounded-2xl border border-dashed border-grid-blue/40 bg-grid-blue-soft/30 p-3.5 flex items-center justify-between gap-3">
                <p className="text-xs text-muted leading-relaxed">
                  <strong className="text-foreground">Guided setup:</strong>{" "}
                  Enable at least 2 Core templates (e.g. Strength + Steps or
                  Water) to build your full daily routine.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setEditingCommitment(null);
                    setModalOpen(true);
                  }}
                  className="shrink-0 rounded-full bg-grid-blue text-white text-[11px] font-medium px-3 py-1.5"
                >
                  + Add
                </button>
              </div>
            )}

            {/* CORE Activities (Streak-Bearing) */}
            <div className="space-y-3">
              <div className="flex items-center justify-between px-1">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">
                  Core commitments ({coreCommitments.length})
                </h2>
                <span className="text-[11px] text-muted">
                  Streak-bearing · +10 XP
                </span>
              </div>
              {coreCommitments.length === 0 ? (
                <div className="bg-surface border border-border rounded-2xl p-5 text-center text-xs text-muted">
                  No Core activities enabled yet. Tap <strong>+ Activity</strong>{" "}
                  above to start your Daily Counter.
                </div>
              ) : (
                coreCommitments.map(renderActivityCard)
              )}
            </div>

            {/* BONUS Activities (Optional XP) */}
            {bonusCommitments.length > 0 && (
              <div className="space-y-3">
                <div className="flex items-center justify-between px-1">
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">
                    Bonus habits ({bonusCommitments.length})
                  </h2>
                  <span className="text-[11px] text-muted">
                    Optional · +5 XP
                  </span>
                </div>
                {bonusCommitments.map(renderActivityCard)}
              </div>
            )}

            {/* Reset & Clear All Activities */}
            {commitments.length > 0 && (
              <div className="pt-1">
                <button
                  type="button"
                  disabled={resettingAll}
                  onClick={() => void resetAllActivities()}
                  className="w-full py-2.5 px-3 rounded-2xl border border-red-200 bg-red-50/50 text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300 text-xs font-medium inline-flex items-center justify-center gap-2 hover:bg-red-50 dark:hover:bg-red-950/50 disabled:opacity-50 transition"
                >
                  {resettingAll ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <RotateCcw className="w-3.5 h-3.5" />
                  )}
                  Reset &amp; clear all activities
                </button>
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
                Raw logs and streaks stay private. Only friends you explicitly
                opt in on the Circle tab can receive a check-in prompt.
              </p>

              {optedInFriends.length === 0 ? (
                <Link
                  href="/circle"
                  className="inline-block text-xs font-medium text-grid-blue underline underline-offset-2"
                >
                  Enable a trusted friend on the Circle tab →
                </Link>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {optedInFriends.map((friend) => {
                    const sent = nudgeSentTo === friend.displayName;
                    const friendLive =
                      liveStreaksMap[friend.id] ??
                      friend.liveStreak ?? {
                        currentStreak: 0,
                        todayStatus: "PENDING" as const,
                      };
                    return (
                      <button
                        key={friend.id}
                        type="button"
                        onClick={() =>
                          void sendNudge(friend.id, friend.displayName)
                        }
                        className={`px-3 py-1.5 rounded-full text-xs font-medium border inline-flex items-center gap-1.5 transition ${
                          sent
                            ? "bg-grid-blue-soft border-grid-blue text-grid-blue"
                            : "border-border bg-background hover:bg-surface-muted"
                        }`}
                      >
                        <span>
                          {sent
                            ? `Prompt sent to ${friend.displayName}`
                            : `Ask ${friend.displayName}`}
                        </span>
                        <StreakPill
                          streak={friendLive.currentStreak}
                          todayStatus={friendLive.todayStatus}
                          size="xs"
                        />
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          </>
        )}
      </div>

      {/* Floating Duolingo-style XP Pop Toast */}
      {xpToast && (
        <div
          key={xpToast.id}
          onAnimationEnd={() => setXpToast(null)}
          className="animate-xp-pop pointer-events-none fixed bottom-28 left-1/2 z-50 rounded-full bg-grid-blue text-white border-2 border-[#1d4ed8] px-4 py-1.5 text-xs font-mono font-bold shadow-lg inline-flex items-center gap-1.5"
        >
          <Sparkles className="w-3.5 h-3.5" />
          {xpToast.label}
        </div>
      )}

      <AnimatePresence>
        {modalOpen && (
          <ActivityFormModal
            localDate={localDate}
            existingTypes={existingPresetTypes}
            activeCustomCount={activeCustomCount}
            editing={editingCommitment}
            onClose={() => setModalOpen(false)}
            onSaved={async (notice) => {
              if (notice) setInfoNotice(notice);
              setAnalyticsRefreshKey((k) => k + 1);
              if (localDate) await loadToday(localDate, localHour);
            }}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { AnimatePresence, motion } from "framer-motion";
import confetti from "canvas-confetti";
import {
  AlertTriangle,
  BarChart3,
  CalendarClock,
  Check,
  Clock,
  Loader2,
  Minus,
  Plus,
  RotateCcw,
  Share2,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import { AuthGate } from "@/components/AuthGate";
import {
  ActivityFormModal,
  ActivityIcon,
  type EditableCommitment,
} from "@/components/ActivityFormModal";
import { useLiveStreaks } from "@/components/LiveStreakProvider";
import {
  GRID_SPRING,
  OdometerNumber,
  StreakPill,
} from "@/components/UserIdentity";
import { MemberAvatar } from "@/components/MemberAvatar";
import { GridLogo } from "@/components/GridLogo";
import { ConfirmSheet } from "@/components/ConfirmSheet";
import { TodaySkeleton } from "@/components/GridSkeletons";
import { playDailyCompleteChime, playHabitPop } from "@/lib/sound";
import {
  deleteCached,
  getCached,
  readPersistedCache,
  setCached,
} from "@/lib/client-cache";
import { triggerFirstTimeTourIfNeeded } from "@/lib/guided-tour";
import { useTextInputFocused } from "@/lib/use-input-focused";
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
    avatarUrl?: string | null;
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
    weekday: "short",
    day: "numeric",
    month: "short",
  })
    .format(new Date())
    .toUpperCase();
}

function getLocalDayOfWeek() {
  return new Date().getDay();
}

function formatShortTileDate(iso: string, todayIso: string) {
  if (iso === todayIso) return "Today";
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return iso;
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(y, m - 1, d)));
}

function formatDayTileStatus(status: Last7DayTile["status"]) {
  switch (status) {
    case "COMPLETED":
      return "Perfect Day";
    case "RECOVERED":
      return "Recovered";
    case "PARTIAL":
      return "Partial";
    case "REST_DAY":
      return "Rest Day";
    case "MISSED":
      return "Missed";
    default:
      return "In Progress";
  }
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
        "#0B0D11",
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
    () => "TODAY"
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

  const [loggingYesterday, setLoggingYesterday] = useState(false);
  const [selected7DayDate, setSelected7DayDate] = useState<string | null>(null);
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
      avatarUrl?: string | null;
      liveStreak?: LiveStreakBadgeData;
    }[]
  >(cachedToday?.optedInFriends ?? []);

  const [savingId, setSavingId] = useState<string | null>(null);
  const [resettingAll, setResettingAll] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [recovering, setRecovering] = useState(false);
  const [sharedIds, setSharedIds] = useState<Record<string, boolean>>({});
  const [nudgeSentTo, setNudgeSentTo] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [infoNotice, setInfoNotice] = useState<string | null>(null);

  const [xpToast, setXpToast] = useState<{ id: number; label: string } | null>(
    null
  );
  const [celebration, setCelebration] = useState<{
    streakCount: number;
    milestone: number | null;
    shared: boolean;
  } | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const inputFocused = useTextInputFocused();
  const [editingCommitment, setEditingCommitment] =
    useState<EditableCommitment | null>(null);

  const loadToday = useCallback(
    async (dateStr: string, hourVal: number) => {
      try {
        const qs = `?date=${encodeURIComponent(dateStr)}&hour=${hourVal}`;
        const req = fetch(`/api/today${qs}`, { cache: "no-store" });
        await Promise.resolve();
        const persisted = readPersistedCache<TodayPayload>("today");
        if (persisted?.authenticated && persisted.localDate === dateStr) {
          setAuthenticated(true);
          setUserId(persisted.userId ?? null);
          setYesterdayDate(persisted.yesterdayDate ?? "");
          setCommitments(persisted.commitments ?? []);
          setTodayLogs(persisted.todayLogsByCommitment ?? {});
          setYesterdayLogs(persisted.yesterdayLogsByCommitment ?? {});
          setTodaySummary(persisted.todaySummary ?? null);
          setYesterdaySummary(persisted.yesterdaySummary ?? null);
          setStreak(persisted.streak ?? null);
          setGraceOpen(Boolean(persisted.graceWindowOpenForYesterday));
          setCanRescheduleStrength(
            Boolean(persisted.canRescheduleStrengthThisWeek)
          );
          setCanForgotOverride(
            Boolean(persisted.canUseMonthlyForgotOverride)
          );
          setLast7Days(persisted.last7Days ?? []);
          setOptedInFriends(persisted.optedInFriends ?? []);
          if (persisted.liveStreaks) {
            hydrateStreaks(persisted.liveStreaks);
          }
          setLoading(false);
        }

        const res = await req;
        const data = (await res.json()) as TodayPayload;
        if (!data.authenticated) {
          setAuthenticated(false);
          setLoading(false);
          return;
        }
        setCached("today", data);
        setAuthenticated(true);
        triggerFirstTimeTourIfNeeded();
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
      } finally {
        setLoading(false);
      }
    },
    [hydrateStreaks, setLiveStreak]
  );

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
      overrides?.amount !== undefined
        ? overrides.amount
        : (existingLog?.amount ?? null);
    const nextDuration =
      overrides?.durationMinutes !== undefined
        ? overrides.durationMinutes
        : (existingLog?.duration_minutes ?? null);
    const optimisticStatus =
      status === "in_progress" &&
      lockedTarget > 0 &&
      ((nextAmount !== null && nextAmount >= lockedTarget) ||
        (commitment.tracking_method === "duration" &&
          nextDuration !== null &&
          nextDuration >= lockedTarget))
        ? "completed"
        : status;
    const willBeDone = optimisticStatus === "completed";

    const optimisticLog: ActivityLog = {
      id: existingLog?.id ?? `temp-${commitment.id}`,
      commitment_id: commitment.id,
      local_date: activeDate,
      status: optimisticStatus,
      originally_missed: existingLog?.originally_missed ?? false,
      duration_minutes: nextDuration,
      amount: nextAmount,
      notes: existingLog?.notes ?? null,
    };

    if (isYesterdayTarget) {
      setYesterdayLogs((prev) => ({ ...prev, [commitment.id]: optimisticLog }));
    } else {
      setTodayLogs((prev) => ({ ...prev, [commitment.id]: optimisticLog }));
    }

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

      if (
        nowPerfect &&
        !wasPerfect &&
        prevStreak.last_completed_date !== localDate
      ) {
        nextStreakVal += 1;
        nextTodayStatus = "COMPLETED";
        optimisticPerfectTriggered = true;
      } else if (
        !nowPerfect &&
        wasPerfect &&
        prevStreak.last_completed_date === localDate
      ) {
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
          label: "+25 XP Perfect Day",
        }));
      } else if (willBeDone && !wasDone) {
        playHabitPop();
        setXpToast((prev) => ({
          id: (prev?.id ?? 0) + 1,
          label: `+${commitment.tier === "CORE" ? 10 : 5} XP`,
        }));
      }
    }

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
        setFeedback(data.error || "Could not save activity.");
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

      deleteCached(["analytics"]);

      if (data.justCompletedDay) {
        if (!optimisticPerfectTriggered) {
          playDailyCompleteChime();
          fireGridConfetti();
          setXpToast((prev) => ({
            id: (prev?.id ?? 0) + 1,
            label: "+25 XP Perfect Day",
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

  async function adjustAmount(commitment: EditableCommitment, delta: number) {
    const existingLog = activeLogs[commitment.id];
    const current = existingLog?.amount ?? 0;
    const nextAmount = Math.max(0, Math.round((current + delta) * 100) / 100);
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

  async function adjustDuration(commitment: EditableCommitment, delta: number) {
    const existingLog = activeLogs[commitment.id];
    const lockedTarget =
      activeSummary?.locked_targets?.[commitment.id] ??
      commitment.daily_target ??
      0;
    const isAlreadyDone =
      existingLog?.status === "completed" ||
      existingLog?.status === "recovered";
    const current =
      existingLog?.duration_minutes ??
      (isAlreadyDone && lockedTarget > 0 ? lockedTarget : 0);
    const nextMinutes = Math.max(0, Math.round(current + delta));
    const status =
      (lockedTarget > 0 && nextMinutes >= lockedTarget) ||
      (lockedTarget === 0 && nextMinutes > 0)
        ? "completed"
        : "in_progress";
    await saveActivityLog(commitment, status, {
      durationMinutes: nextMinutes > 0 ? nextMinutes : null,
    });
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
        setInfoNotice(`Moved to ${data.rescheduledTo}.`);
        deleteCached(["analytics"]);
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
        setInfoNotice(`Restored · ${data.recoveredDate} marked recovered.`);
        deleteCached(["analytics"]);
        await loadToday(localDate, localHour);
      }
    } finally {
      setRecovering(false);
    }
  }

  async function shareCheckin(
    commitment: EditableCommitment,
    log: ActivityLog
  ) {
    let summary = `Completed ${commitment.title}.`;
    if (commitment.tracking_method === "duration" && log.duration_minutes) {
      summary = `${commitment.title} · ${log.duration_minutes} ${commitment.target_unit || "min"}`;
    } else if (
      (commitment.tracking_method === "quantity" ||
        commitment.tracking_method === "counter") &&
      log.amount !== null
    ) {
      summary = `${commitment.title} · ${log.amount.toLocaleString()} ${commitment.target_unit || ""}`.trim();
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
      ? `${celebration.milestone}-day streak on Grid.`
      : `Perfect Day · ${celebration.streakCount}-day streak.`;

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
    }
  }

  async function resetAllActivities() {
    if (!localDate) return;

    setResettingAll(true);
    try {
      const res = await fetch("/api/commitments/reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ localDate }),
      });
      if (res.ok) {
        setCelebration(null);
        setConfirmResetOpen(false);
        deleteCached(["analytics"]);
        await loadToday(localDate, localHour);
      }
    } finally {
      setResettingAll(false);
    }
  }

  if (loading) {
    return <TodaySkeleton />;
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

  function renderHabitRow(c: EditableCommitment) {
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
    const method: TrackingMethod = c.tracking_method || "checkbox";
    const isNumeric = method === "quantity" || method === "counter";
    const isDuration = method === "duration";
    const stepInc = c.step_increment || (isDuration ? 5 : 1);
    const lockedTarget =
      activeSummary?.locked_targets?.[c.id] ?? c.daily_target ?? 0;
    const currentAmount = log?.amount ?? 0;
    const currentDuration =
      log?.duration_minutes ??
      (isCompleted && isDuration && lockedTarget > 0 ? lockedTarget : 0);
    const durationChipUnit = (c.target_unit || "min")
      .toLowerCase()
      .startsWith("min")
      ? "m"
      : ` ${c.target_unit}`;
    const fillPct = isCompleted
      ? 100
      : isNumeric && lockedTarget > 0
        ? Math.min(100, Math.round((currentAmount / lockedTarget) * 100))
        : isDuration && lockedTarget > 0
          ? Math.min(100, Math.round((currentDuration / lockedTarget) * 100))
          : 0;
    const isStrength = c.activity_type === "resistance_training";

    let subtitle = "";
    if (isFutureStart) {
      subtitle = `Starts ${c.effective_from_date}`;
    } else if (isRescheduled) {
      subtitle = "Moved to tomorrow";
    } else if (isNumeric) {
      subtitle = `${currentAmount.toLocaleString()} / ${lockedTarget > 0 ? lockedTarget.toLocaleString() : "—"} ${c.target_unit || ""}`.trim();
    } else if (isDuration) {
      subtitle = `${currentDuration.toLocaleString()} / ${lockedTarget > 0 ? lockedTarget.toLocaleString() : "—"} ${c.target_unit || "min"}`.trim();
    } else if (!isScheduledToday) {
      subtitle = "Rest day";
    }

    function handleToggleCheck() {
      if (isCompleted) {
        void saveActivityLog(c, "in_progress", {
          durationMinutes: null,
          amount: isNumeric ? 0 : null,
        });
      } else {
        void saveActivityLog(c, "completed", {
          durationMinutes: isDuration
            ? currentDuration >= lockedTarget && currentDuration > 0
              ? currentDuration
              : lockedTarget || stepInc
            : null,
          amount: isNumeric
            ? currentAmount >= lockedTarget
              ? currentAmount
              : lockedTarget || 1
            : null,
        });
      }
    }

    return (
      <div
        key={c.id}
        className="relative overflow-hidden transition-colors"
      >
        {/* Liquid cobalt progress fill behind numeric rows */}
        {fillPct > 0 && (
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute inset-y-0 left-0 transition-all duration-400 ease-out ${
              isCompleted
                ? "bg-grid-blue/[0.08] dark:bg-grid-blue/[0.15]"
                : "bg-grid-blue/[0.11] dark:bg-grid-blue/[0.18]"
            }`}
            style={{ width: `${fillPct}%` }}
          />
        )}

        <div className="relative z-10 flex items-center gap-3.5 px-4 py-3.5">
          {/* Tactile circular check button */}
          <motion.button
            type="button"
            whileTap={{ scale: 0.88 }}
            transition={GRID_SPRING}
            aria-label={isCompleted ? `Undo ${c.title}` : `Complete ${c.title}`}
            onClick={handleToggleCheck}
            className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 border-2 transition-colors ${
              isCompleted
                ? "bg-grid-blue border-grid-blue text-white shadow-[0_3px_10px_rgba(37,99,235,0.3)]"
                : "bg-background border-border text-muted hover:border-grid-blue/60"
            }`}
          >
            {isCompleted ? (
              <Check className="w-5 h-5" strokeWidth={2.75} />
            ) : (
              <ActivityIcon type={c.activity_type} className="w-4 h-4" />
            )}
          </motion.button>

          {/* Clean tappable center — tap title to customize or remove */}
          <button
            type="button"
            onClick={() => {
              setEditingCommitment(c);
              setModalOpen(true);
            }}
            className="flex-1 min-w-0 text-left"
          >
            <p
              className={`text-[15px] font-semibold tracking-tight truncate ${
                isCompleted ? "text-foreground/65 line-through" : "text-foreground"
              }`}
            >
              {c.title}
            </p>
            <div className="flex items-center gap-2 mt-0.5">
              {subtitle && (
                <span className="font-mono text-[11px] text-muted truncate">
                  {subtitle}
                </span>
              )}
              {c.pending_changes && (
                <span className="font-mono text-[10px] text-muted bg-surface-muted px-1.5 py-0.5 rounded">
                  T+1
                </span>
              )}
            </div>
          </button>

          {/* Right action zone */}
          <div className="flex items-center gap-1.5 shrink-0">
            {isCompleted && log ? (
              <>
                {isDuration && (
                  <button
                    type="button"
                    onClick={() => void adjustDuration(c, stepInc)}
                    aria-label={`Add ${stepInc} ${c.target_unit || "min"} to ${c.title}`}
                    className="px-2 py-1.5 rounded-full border border-border bg-surface text-[11px] font-mono font-semibold text-grid-blue hover:border-grid-blue/50 active:scale-90 transition inline-flex items-center gap-0.5"
                  >
                    <Plus className="w-3 h-3" strokeWidth={2.5} />
                    {stepInc}
                    {durationChipUnit}
                  </button>
                )}
                <button
                  type="button"
                  disabled={Boolean(sharedIds[c.id])}
                  onClick={() => void shareCheckin(c, log)}
                  aria-label={`Share ${c.title} check-in`}
                  className={`px-2.5 py-1.5 rounded-full text-[11px] font-semibold inline-flex items-center gap-1 transition ${
                    sharedIds[c.id]
                      ? "bg-grid-blue-soft text-grid-blue opacity-70"
                      : "bg-surface border border-border text-foreground hover:border-grid-blue/40"
                  }`}
                >
                  <Share2 className="w-3 h-3" />
                  {sharedIds[c.id] ? "Shared" : "Share"}
                </button>
              </>
            ) : isNumeric ? (
              <>
                {currentAmount > 0 && (
                  <button
                    type="button"
                    onClick={() => void adjustAmount(c, -stepInc)}
                    aria-label={`Subtract ${stepInc}`}
                    className="w-8 h-8 rounded-full border border-border bg-surface text-muted hover:text-foreground flex items-center justify-center active:scale-90 transition"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void adjustAmount(c, stepInc)}
                  className="duo-btn-blue px-3 py-1.5 text-xs font-mono inline-flex items-center gap-0.5"
                >
                  <Plus className="w-3 h-3" strokeWidth={2.75} />
                  {stepInc}
                </button>
              </>
            ) : isDuration ? (
              <>
                {currentDuration > 0 && (
                  <button
                    type="button"
                    onClick={() => void adjustDuration(c, -stepInc)}
                    aria-label={`Subtract ${stepInc} ${c.target_unit || "min"}`}
                    className="w-8 h-8 rounded-full border border-border bg-surface text-muted hover:text-foreground flex items-center justify-center active:scale-90 transition"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void adjustDuration(c, stepInc)}
                  className="duo-btn-blue px-3 py-1.5 text-xs font-mono inline-flex items-center gap-0.5"
                >
                  <Plus className="w-3 h-3" strokeWidth={2.75} />
                  {stepInc}
                  {durationChipUnit}
                </button>
              </>
            ) : isStrength &&
              isLockedForDay &&
              !loggingYesterday &&
              canRescheduleStrength ? (
              <button
                type="button"
                disabled={savingId === c.id}
                onClick={() => void rescheduleStrength(c)}
                className="px-2.5 py-1.5 rounded-full border border-border bg-background text-[11px] font-medium text-muted hover:text-foreground inline-flex items-center gap-1"
              >
                <CalendarClock className="w-3 h-3" />
                +1d
              </button>
            ) : null}
          </div>
        </div>
      </div>
    );
  }

  const selected7DayTile = selected7DayDate
    ? (last7Days.find((d) => d.date === selected7DayDate) ?? null)
    : null;

  return (
    <div className="flex flex-col">
      {/* Crisp Minimal Single-Row Header */}
      <header className="sticky top-0 z-30 bg-background/85 backdrop-blur-xl border-b border-border/70 px-5 pt-safe pb-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <GridLogo className="w-[18px] h-6 text-foreground" />
          <h1 className="text-xl font-bold tracking-[-0.04em]">GRID</h1>
        </div>

        <Link
          href="/account?tab=analytics"
          className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-1.5 text-xs font-semibold text-foreground hover:border-grid-blue/50 active:scale-95 transition shrink-0"
        >
          <BarChart3 className="w-3.5 h-3.5 text-grid-blue" />
          <span>Analytics</span>
        </Link>
      </header>

      <div className="px-4 pt-4 pb-24 space-y-5">
        {feedback && (
          <p className="text-xs text-red-700 bg-red-50 border border-red-200 dark:bg-red-950/40 dark:border-red-900/60 dark:text-red-300 rounded-xl p-3">
            {feedback}
          </p>
        )}

        {infoNotice && (
          <div className="flex items-center justify-between gap-2 text-xs text-grid-blue bg-grid-blue-soft rounded-xl px-3.5 py-2.5 font-medium">
            <span>{infoNotice}</span>
            <button
              type="button"
              onClick={() => setInfoNotice(null)}
              aria-label="Dismiss"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <>
            {/* Obsidian Performance Club Hero Card */}
            <section
              className={`rounded-3xl p-5 text-white border transition-all duration-500 shadow-[0_14px_34px_rgba(11,13,17,0.22)] space-y-5 ${
                isPerfectDay
                  ? "bg-gradient-to-br from-[#1d4ed8] via-[#2563eb] to-[#1e40af] border-white/20 bg-dot-grid-dark"
                  : "bg-obsidian border-white/10 bg-dot-grid-dark"
              }`}
            >
              {/* Top Telemetry Meta */}
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-white/60">
                  {loggingYesterday
                    ? `GRACE · ${yesterdayDate}`
                    : isRestDay
                      ? `${todayLabel} · REST`
                      : todayLabel}
                </span>
                <span className="font-mono text-[11px] font-semibold text-white/85 bg-white/10 px-2.5 py-0.5 rounded-full">
                  +{activeSummary?.xp_earned ?? 0} XP
                </span>
              </div>

              {/* Giant Streak Number + Live Grid Tile */}
              <div className="flex items-end justify-between gap-4">
                <div>
                  <div className="flex items-baseline gap-2">
                    <span className="text-[54px] font-bold font-mono tracking-[-0.05em] leading-none">
                      <OdometerNumber value={streak?.current_streak ?? 0} />
                    </span>
                    <span className="text-xs font-semibold uppercase tracking-[0.14em] text-white/65">
                      {isAtRisk ? "AT RISK" : "DAY STREAK"}
                    </span>
                  </div>
                  <p className="text-xs text-white/60 font-mono mt-2">
                    {isRestDay
                      ? "Rest day · Streak safe"
                      : `${completedN} of ${requiredN} core · ${completionPct}%`}
                  </p>
                </div>

                {/* Live Proportional Grid Tile */}
                <motion.div
                  key={isPerfectDay ? "perfect" : `fill-${completedN}`}
                  initial={{ scale: 0.9 }}
                  animate={{ scale: 1 }}
                  transition={GRID_SPRING}
                  className={`w-16 h-16 rounded-2xl border p-1.5 flex flex-col justify-end overflow-hidden shrink-0 ${
                    isPerfectDay
                      ? "bg-white text-grid-blue border-white shadow-[0_0_24px_rgba(255,255,255,0.4)]"
                      : isRestDay
                        ? "bg-white/5 border-dashed border-white/25 items-center justify-center"
                        : "bg-white/8 border-white/15"
                  }`}
                >
                  {isPerfectDay ? (
                    <div className="w-full h-full flex items-center justify-center">
                      <Check className="w-8 h-8" strokeWidth={3} />
                    </div>
                  ) : isRestDay ? (
                    <span className="text-[10px] font-mono text-white/60">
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
                                ? "bg-[#3b82f6] shadow-[0_0_8px_rgba(59,130,246,0.6)]"
                                : "bg-white/12"
                            }`}
                          />
                        )
                      )}
                    </div>
                  )}
                </motion.div>
              </div>

              {/* Sleek Telemetry Progress Track */}
              {!isRestDay && (
                <div className="club-bar-track">
                  <div
                    className="club-bar-fill"
                    style={{
                      width: `${completionPct}%`,
                      background: isPerfectDay ? "#ffffff" : "#3b82f6",
                    }}
                  />
                </div>
              )}

              {/* Interactive 7-Day Honest Strip */}
              {last7Days.length > 0 && (
                <div className="space-y-2 pt-1">
                  <div className="grid grid-cols-7 gap-1.5">
                    {last7Days.map((day) => {
                      const isToday = day.date === localDate;
                      const isSelected = selected7DayDate === day.date;
                      const done =
                        day.status === "COMPLETED" ||
                        day.status === "RECOVERED";
                      return (
                        <button
                          key={day.date}
                          type="button"
                          onClick={() => {
                            playHabitPop();
                            setSelected7DayDate((prev) =>
                              prev === day.date ? null : day.date
                            );
                          }}
                          aria-pressed={isSelected}
                          aria-label={`Inspect ${day.date}`}
                          className={`flex flex-col items-center py-1.5 rounded-xl text-[10px] font-mono transition active:scale-95 ${
                            done
                              ? isPerfectDay
                                ? "bg-white/25 text-white font-bold"
                                : "bg-grid-blue text-white font-bold"
                              : isToday
                                ? "bg-white/15 text-white ring-1 ring-white/30"
                                : "bg-white/5 text-white/45 hover:bg-white/10"
                          } ${isSelected ? "ring-2 ring-white scale-[1.03]" : ""}`}
                        >
                          <span>{DAY_LABELS[day.dow]}</span>
                          <span className="mt-1 h-3 flex items-center">
                            {day.status === "COMPLETED" ? (
                              <Check className="w-3 h-3" strokeWidth={2.75} />
                            ) : day.status === "RECOVERED" ? (
                              <ShieldCheck className="w-3 h-3" />
                            ) : day.status === "PARTIAL" ? (
                              <span className="w-1.5 h-1.5 rounded-full bg-[#60a5fa]" />
                            ) : (
                              <span className="w-1 h-1 rounded-full bg-white/25" />
                            )}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <AnimatePresence initial={false}>
                    {selected7DayTile && (
                      <motion.div
                        key={selected7DayTile.date}
                        initial={{ opacity: 0, y: -4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        transition={{ duration: 0.16 }}
                        className="flex items-center justify-between gap-2 rounded-xl bg-white/10 border border-white/15 px-3 py-2 text-[11px] font-mono text-white/90"
                      >
                        <div className="flex items-center gap-1.5 min-w-0 truncate">
                          <span className="font-bold text-white">
                            {formatShortTileDate(
                              selected7DayTile.date,
                              localDate
                            )}
                          </span>
                          <span className="text-white/40">·</span>
                          <span>
                            {formatDayTileStatus(selected7DayTile.status)}
                          </span>
                          <span className="text-white/40">·</span>
                          <span>
                            {selected7DayTile.requiredCoreCount > 0
                              ? `${selected7DayTile.completedCoreCount}/${selected7DayTile.requiredCoreCount} Core`
                              : "Rest"}
                          </span>
                          {selected7DayTile.xpEarned > 0 && (
                            <>
                              <span className="text-white/40">·</span>
                              <span className="text-[#93c5fd] font-semibold">
                                +{selected7DayTile.xpEarned} XP
                              </span>
                            </>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => setSelected7DayDate(null)}
                          aria-label="Close day summary"
                          className="text-white/55 hover:text-white shrink-0"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              )}
            </section>

            {/* Instant Celebration Share Prompt */}
            <AnimatePresence>
              {celebration && (
                <motion.section
                  initial={{ opacity: 0, y: -8, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -8, scale: 0.97 }}
                  transition={GRID_SPRING}
                  className="club-panel p-4 flex items-center justify-between gap-3"
                >
                  <div>
                    <p className="text-sm font-bold text-foreground">
                      {celebration.milestone
                        ? `${celebration.milestone}-day milestone`
                        : "Perfect day locked"}
                    </p>
                    <p className="text-xs text-muted">
                      Share your check-in with your circle?
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={celebration.shared}
                      onClick={() => void sharePerfectDay()}
                      className="duo-btn-blue px-3.5 py-2 text-xs"
                    >
                      {celebration.shared ? "Shared" : "Share"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setCelebration(null)}
                      aria-label="Dismiss"
                      className="p-1.5 text-muted hover:text-foreground"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </motion.section>
              )}
            </AnimatePresence>

            {/* 2-Hour Late-Night Grace Window (only visible 00:00–02:00) */}
            {graceOpen && (
              <section className="club-panel p-3.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 text-xs">
                  <Clock className="w-4 h-4 text-grid-blue shrink-0" />
                  <span className="font-medium">
                    Grace window open for {yesterdayDate} until 2 AM
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setLoggingYesterday((v) => !v)}
                  className="shrink-0 text-xs font-semibold text-grid-blue"
                >
                  {loggingYesterday ? "Today" : "Log yesterday"}
                </button>
              </section>
            )}

            {/* 24-Hour Recovery Card (only visible when streak is frozen at risk) */}
            {isAtRisk && streak?.at_risk_date && (
              <section className="club-panel p-4 border-foreground/30 space-y-3">
                <div className="flex items-center gap-2.5">
                  <AlertTriangle className="w-4 h-4 text-grid-blue shrink-0" />
                  <p className="text-sm font-semibold">
                    {streak.current_streak}-day streak frozen (24h window)
                  </p>
                </div>
                <div className="flex flex-col gap-2">
                  {canForgotOverride && (
                    <button
                      type="button"
                      disabled={recovering}
                      onClick={() => void applyRecovery("forgot_override")}
                      className="duo-btn-blue w-full py-2.5 text-xs"
                    >
                      Restore with monthly grace pass (1/mo)
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={recovering}
                    onClick={() => void applyRecovery("recovery")}
                    className="duo-btn-outline w-full py-2.5 text-xs"
                  >
                    Apply Streak Recovery
                  </button>
                </div>
              </section>
            )}

            {/* CORE Habits List */}
            <div className="space-y-2">
              <div className="flex items-center justify-between px-1">
                <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">
                  Core
                </h2>
                <span className="font-mono text-[11px] text-muted">
                  Tap row to edit
                </span>
              </div>

              {coreCommitments.length === 0 ? (
                <button
                  type="button"
                  onClick={() => {
                    setEditingCommitment(null);
                    setModalOpen(true);
                  }}
                  className="w-full club-panel border-dashed p-6 text-center space-y-1 hover:border-grid-blue/50 transition"
                >
                  <p className="text-sm font-semibold">Add Core habits</p>
                  <p className="text-xs text-muted">
                    Strength, Steps, Sunlight, Water, Meditation, or Custom
                  </p>
                </button>
              ) : (
                <div className="club-panel divide-y divide-border overflow-hidden">
                  {coreCommitments.map(renderHabitRow)}
                </div>
              )}
            </div>

            {/* BONUS Habits List */}
            {bonusCommitments.length > 0 && (
              <div className="space-y-2">
                <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted px-1">
                  Bonus
                </h2>
                <div className="club-panel divide-y divide-border overflow-hidden">
                  {bonusCommitments.map(renderHabitRow)}
                </div>
              </div>
            )}

            {/* Minimal Friend Check-In Strip */}
            {optedInFriends.length > 0 ? (
              <section className="space-y-2">
                <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted px-1">
                  Ask for a check-in
                </h2>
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
                        className={`pl-2 pr-3 py-1.5 rounded-full text-xs font-semibold border inline-flex items-center gap-2 transition ${
                          sent
                            ? "bg-grid-blue text-white border-grid-blue"
                            : "bg-surface border-border text-foreground hover:border-grid-blue/50"
                        }`}
                      >
                        <MemberAvatar
                          seed={friend.id}
                          name={friend.displayName}
                          handle={friend.handle}
                          avatarUrl={friend.avatarUrl}
                          size="xs"
                        />
                        <span>{sent ? `Pinged ${friend.displayName}` : friend.displayName}</span>
                        <StreakPill
                          streak={friendLive.currentStreak}
                          todayStatus={friendLive.todayStatus}
                          size="xs"
                        />
                      </button>
                    );
                  })}
                </div>
              </section>
            ) : (
              <div className="px-1">
                <Link
                  href="/circle"
                  className="text-xs text-muted hover:text-grid-blue transition"
                >
                  + Enable a friend for check-in nudges in Circle
                </Link>
              </div>
            )}

            {/* Discreet Reset Action */}
            {commitments.length > 0 && (
              <div className="pt-2 flex justify-center">
                <button
                  type="button"
                  disabled={resettingAll}
                  onClick={() => setConfirmResetOpen(true)}
                  className="inline-flex items-center gap-1.5 text-xs text-muted hover:text-red-500 disabled:opacity-50 py-2 transition"
                >
                  {resettingAll ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <RotateCcw className="w-3.5 h-3.5" />
                  )}
                  Reset all activities
                </button>
              </div>
            )}
        </>
      </div>

      {/* Floating Add Action Button just above the bottom 3-tab dock (matches Home's Post button) */}
      <AnimatePresence>
        {!modalOpen && !confirmResetOpen && !inputFocused && (
          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.94 }}
            transition={{ type: "spring", stiffness: 400, damping: 26 }}
            className="fixed bottom-[82px] left-1/2 -translate-x-1/2 z-30 pointer-events-none"
          >
            <button
              type="button"
              onClick={() => {
                setEditingCommitment(null);
                setModalOpen(true);
              }}
              className="pointer-events-auto duo-btn-blue inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full text-sm shadow-[0_10px_28px_rgba(37,99,235,0.4)]"
            >
              <Plus className="w-4 h-4" strokeWidth={2.75} />
              Add
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Floating XP Toast */}
      {xpToast && (
        <div
          key={xpToast.id}
          onAnimationEnd={() => setXpToast(null)}
          className="animate-xp-pop pointer-events-none fixed bottom-36 left-1/2 z-50 rounded-full bg-obsidian text-white border border-white/15 px-4 py-1.5 text-xs font-mono font-bold shadow-xl inline-flex items-center gap-1.5"
        >
          <Sparkles className="w-3.5 h-3.5 text-[#60a5fa]" />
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
              deleteCached(["analytics"]);
              if (localDate) await loadToday(localDate, localHour);
            }}
          />
        )}
      </AnimatePresence>
      <ConfirmSheet
        open={confirmResetOpen}
        title="Reset all active habits?"
        description="This clears your active checklist and resets your current streak to 0. All past logs in Analytics stay preserved."
        confirmLabel="Reset checklist"
        busy={resettingAll}
        onCancel={() => setConfirmResetOpen(false)}
        onConfirm={() => resetAllActivities()}
      />
    </div>
  );
}

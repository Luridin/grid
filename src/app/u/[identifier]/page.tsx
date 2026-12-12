"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Suspense,
  use,
  useCallback,
  useEffect,
  useState,
  useSyncExternalStore,
} from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowLeft,
  Check,
  Clock,
  Loader2,
  Lock,
  Settings,
  X,
} from "lucide-react";
import { AuthGate } from "@/components/AuthGate";
import { MemberAvatar } from "@/components/MemberAvatar";
import { GRID_SPRING, UserIdentity } from "@/components/UserIdentity";
import { ActivityIcon } from "@/components/ActivityFormModal";
import { AnalyticsView } from "@/components/PersonalAnalyticsPanel";
import { useLiveStreaks } from "@/components/LiveStreakProvider";
import {
  getCached,
  readPersistedCache,
  setCached,
} from "@/lib/client-cache";
import type { LiveStreakBadgeData } from "@/lib/live-streaks";
import type { MemberAnalyticsData } from "@/lib/member-analytics";

const DAY_LABELS = ["S", "M", "T", "W", "T", "F", "S"];

type ProfileTab = "timeline" | "habits" | "analytics";

type MemberHabit = {
  id: string;
  activityType: string;
  title: string;
  tier: "CORE" | "BONUS";
  trackingMethod: string;
  dailyTarget: number | null;
  targetUnit: string | null;
  scheduledDays: number[];
  isDueToday: boolean;
  todayLog: {
    status: string;
    durationMinutes: number | null;
    amount: number | null;
  } | null;
};

type MemberTimelineResponse = {
  id: string;
  authorId: string;
  authorName: string;
  authorHandle: string | null;
  authorAvatarUrl?: string | null;
  authorStreak?: LiveStreakBadgeData;
  body: string;
  createdAt: string;
};

type MemberTimelinePost = {
  id: string;
  kind: "photo" | "checkin";
  caption: string;
  audience: "all_friends" | "close_circle";
  createdAt: string;
  reactions: { emoji: string; count: number; reactedByMe: boolean }[];
  responses: MemberTimelineResponse[];
};

type MemberProfilePayload = {
  authenticated: boolean;
  forbidden?: boolean;
  error?: string;
  member?: {
    id: string;
    displayName: string;
    handle: string;
    avatarUrl: string | null;
    joinedAt: string;
    isSelf: boolean;
    liveStreak: LiveStreakBadgeData;
  };
  todaySummary?: {
    date: string;
    requiredCoreCount: number;
    completedCoreCount: number;
    completedBonusCount: number;
    status: string;
    xpEarned: number;
  } | null;
  habits?: MemberHabit[];
  analytics?: MemberAnalyticsData;
  timeline?: MemberTimelinePost[];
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

function formatPostDate(iso: string) {
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso));
}

function formatJoinedDate(iso: string) {
  return new Intl.DateTimeFormat("en-IN", {
    month: "short",
    year: "numeric",
  }).format(new Date(iso));
}

function formatHabitTarget(habit: MemberHabit): string {
  if (habit.trackingMethod === "checkbox") {
    return "1 session";
  }
  if (habit.dailyTarget !== null && habit.dailyTarget > 0) {
    return `${habit.dailyTarget.toLocaleString()} ${habit.targetUnit || (habit.trackingMethod === "duration" ? "min" : "")}`.trim();
  }
  return habit.trackingMethod;
}

function formatTodayProgress(habit: MemberHabit): string | null {
  const log = habit.todayLog;
  if (!log) return null;
  if (habit.trackingMethod === "duration" && log.durationMinutes) {
    return `${log.durationMinutes} min logged`;
  }
  if (
    (habit.trackingMethod === "quantity" ||
      habit.trackingMethod === "counter") &&
    log.amount !== null &&
    log.amount > 0
  ) {
    return `${log.amount.toLocaleString()} ${habit.targetUnit ?? ""} logged`.trim();
  }
  return null;
}

function MemberProfileContent({
  params,
}: {
  params: Promise<{ identifier: string }>;
}) {
  const { identifier } = use(params);
  const decodedId = decodeURIComponent(identifier).trim();
  const cacheKey = `member:${decodedId.toLowerCase()}`;
  const router = useRouter();
  const { hydrateStreaks } = useLiveStreaks();

  const localDate = useSyncExternalStore(
    emptySubscribe,
    getLocalIsoDate,
    () => ""
  );

  const cached = getCached<MemberProfilePayload>(cacheKey);
  const [loading, setLoading] = useState(!cached);
  const [payload, setPayload] = useState<MemberProfilePayload | null>(
    cached ?? null
  );
  const [activeTab, setActiveTab] = useState<ProfileTab>("timeline");
  const [photoLightboxOpen, setPhotoLightboxOpen] = useState(false);

  const loadMember = useCallback(
    async (dateStr: string) => {
      try {
        const qs = dateStr ? `?date=${encodeURIComponent(dateStr)}` : "";
        const req = fetch(
          `/api/members/${encodeURIComponent(decodedId)}${qs}`,
          { cache: "no-store" }
        );

        await Promise.resolve();
        const persisted = readPersistedCache<MemberProfilePayload>(cacheKey);
        if (persisted?.authenticated && persisted.member) {
          setPayload(persisted);
          if (persisted.liveStreaks) {
            hydrateStreaks(persisted.liveStreaks);
          }
          setLoading(false);
        }

        const res = await req;
        const data = (await res.json()) as MemberProfilePayload;
        setPayload(data);
        if (res.ok && data.authenticated && data.member) {
          setCached(cacheKey, data);
          if (data.liveStreaks) {
            hydrateStreaks(data.liveStreaks);
          }
        }
      } finally {
        setLoading(false);
      }
    },
    [decodedId, cacheKey, hydrateStreaks]
  );

  useEffect(() => {
    if (localDate) {
      void loadMember(localDate);
    }
  }, [localDate, loadMember]);

  if (loading) {
    return (
      <div className="flex-1 flex items-center justify-center py-20 text-xs text-muted gap-2">
        <Loader2 className="w-4 h-4 animate-spin text-grid-blue" />
        Loading profile...
      </div>
    );
  }

  if (payload && !payload.authenticated) {
    return <AuthGate />;
  }

  if (!payload || !payload.member) {
    return (
      <div className="flex flex-col flex-1">
        <header className="sticky top-0 z-30 bg-background/85 backdrop-blur-xl border-b border-border/70 px-4 pt-safe pb-3 flex items-center gap-3">
          <button
            type="button"
            onClick={() => router.back()}
            aria-label="Go back"
            className="p-1.5 -ml-1 rounded-full hover:bg-surface-muted transition"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <span className="text-sm font-semibold">Profile</span>
        </header>

        <div className="px-4 py-12">
          <div className="club-panel p-7 text-center space-y-3">
            <div className="w-11 h-11 rounded-2xl bg-surface-muted text-muted mx-auto flex items-center justify-center">
              <Lock className="w-5 h-5" />
            </div>
            <h1 className="text-base font-bold tracking-tight">
              {payload?.forbidden ? "Circle members only" : "Member not found"}
            </h1>
            <p className="text-xs text-muted leading-relaxed">
              {payload?.error ||
                "This member profile is only visible to approved friends in their circle."}
            </p>
            <Link
              href="/account?tab=circle"
              className="duo-btn-blue inline-flex items-center justify-center px-4 py-2 text-xs mt-1"
            >
              Back to Circle
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const { member, todaySummary, habits = [], analytics, timeline = [] } = payload;
  const coreHabits = habits.filter((h) => h.tier === "CORE");
  const bonusHabits = habits.filter((h) => h.tier === "BONUS");

  const requiredCore =
    todaySummary?.requiredCoreCount ??
    coreHabits.filter((h) => h.isDueToday).length;
  const completedCore =
    todaySummary?.completedCoreCount ??
    coreHabits.filter(
      (h) =>
        h.isDueToday &&
        (h.todayLog?.status === "completed" ||
          h.todayLog?.status === "recovered")
    ).length;
  const todayPct =
    requiredCore > 0 ? Math.round((completedCore / requiredCore) * 100) : 100;

  return (
    <div className="flex flex-col">
      {/* Sticky Top Bar */}
      <header className="sticky top-0 z-30 bg-background/85 backdrop-blur-xl border-b border-border/70 px-4 pt-safe pb-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => router.back()}
            aria-label="Go back"
            className="p-1.5 -ml-1 rounded-full hover:bg-surface-muted transition shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <span className="font-mono text-xs font-semibold truncate">
            @{member.handle}
          </span>
        </div>

        {member.isSelf ? (
          <Link
            href="/account"
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-grid-blue bg-grid-blue-soft px-2.5 py-1 rounded-full"
          >
            <Settings className="w-3 h-3" />
            Edit
          </Link>
        ) : (
          <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted bg-surface-muted px-2.5 py-1 rounded-full">
            In Circle
          </span>
        )}
      </header>

      <div className="px-4 py-4 space-y-4">
        {/* Obsidian Member Hero Card */}
        <section className="rounded-3xl bg-obsidian text-white bg-dot-grid-dark border border-white/10 p-5 shadow-[0_16px_36px_rgba(11,13,17,0.24)] space-y-5">
          <div className="flex items-center gap-4">
            <button
              type="button"
              disabled={!member.avatarUrl}
              onClick={() => {
                if (member.avatarUrl) setPhotoLightboxOpen(true);
              }}
              aria-label={
                member.avatarUrl
                  ? `View ${member.displayName}'s profile picture`
                  : undefined
              }
              className="shrink-0 rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-grid-blue disabled:cursor-default"
            >
              <MemberAvatar
                seed={member.id}
                name={member.displayName}
                avatarUrl={member.avatarUrl}
                size="lg"
                className="w-16 h-16 text-lg ring-2 ring-white/20"
              />
            </button>

            <div className="min-w-0 flex-1">
              <UserIdentity
                userId={member.id}
                name={member.displayName}
                initialStreak={member.liveStreak}
                size="md"
                className="[&_span:first-child]:text-white"
              />
              <p className="text-xs text-white/55 font-mono truncate mt-0.5">
                @{member.handle} · Joined {formatJoinedDate(member.joinedAt)}
              </p>
            </div>
          </div>

          {/* 4-column Key Stats */}
          <div className="grid grid-cols-4 gap-2 pt-4 border-t border-white/10">
            <div>
              <p className="text-[10px] uppercase tracking-[0.12em] text-white/50">
                Streak
              </p>
              <p className="font-mono text-base font-bold mt-0.5">
                {analytics?.overview.currentStreak ??
                  member.liveStreak.currentStreak}
                d
              </p>
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-[0.12em] text-white/50">
                Best
              </p>
              <p className="font-mono text-base font-bold mt-0.5">
                {analytics?.overview.bestStreak ?? 0}d
              </p>
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-[0.12em] text-white/50">
                XP
              </p>
              <p className="font-mono text-base font-bold text-[#60a5fa] mt-0.5">
                {(analytics?.overview.totalXp ?? 0).toLocaleString()}
              </p>
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-[0.12em] text-white/50">
                Posts
              </p>
              <p className="font-mono text-base font-bold mt-0.5">
                {timeline.length}
              </p>
            </div>
          </div>

          {/* Today Progress Strip */}
          <div className="space-y-1.5 pt-1">
            <div className="flex items-center justify-between text-[11px] font-mono">
              <span className="text-white/60">
                {requiredCore === 0
                  ? "Today · Scheduled Rest Day"
                  : todaySummary?.status === "COMPLETED"
                    ? "Today · Perfect Day"
                    : `Today · ${completedCore}/${requiredCore} Core done`}
              </span>
              <span className="text-[#60a5fa] font-semibold">
                {requiredCore === 0 ? "Rest" : `${todayPct}%`}
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
              <div
                className="h-full rounded-full bg-grid-blue transition-all duration-300"
                style={{ width: `${requiredCore === 0 ? 100 : todayPct}%` }}
              />
            </div>
          </div>
        </section>

        {/* Segmented 3-Tab Switcher */}
        <div className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-surface-muted border border-border/60">
          {(
            [
              { id: "timeline", label: `Timeline (${timeline.length})` },
              { id: "habits", label: `Habits (${habits.length})` },
              { id: "analytics", label: "Analytics" },
            ] as const
          ).map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`relative py-2 rounded-xl text-xs font-semibold transition-colors ${
                  active
                    ? "text-foreground"
                    : "text-muted hover:text-foreground"
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="member-profile-tab"
                    transition={GRID_SPRING}
                    className="absolute inset-0 rounded-xl bg-surface shadow-xs border border-border/60"
                  />
                )}
                <span className="relative z-10">{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Tab 1: Chronological Timeline */}
        {activeTab === "timeline" && (
          <section className="space-y-3">
            {timeline.length === 0 ? (
              <div className="club-panel p-8 text-center space-y-1.5">
                <p className="text-sm font-semibold">No posts yet</p>
                <p className="text-xs text-muted">
                  {member.isSelf
                    ? "Your shared posts and check-ins will appear here."
                    : `${member.displayName} hasn't shared any posts yet.`}
                </p>
              </div>
            ) : (
              <div className="relative pl-5 space-y-3.5 before:content-[''] before:absolute before:left-[6px] before:top-3 before:bottom-3 before:w-px before:bg-border">
                {timeline.map((post) => (
                  <article
                    key={post.id}
                    className="relative club-panel p-4 space-y-2.5"
                  >
                    <span
                      aria-hidden="true"
                      className="absolute -left-[18px] top-5 w-2.5 h-2.5 rounded-full bg-grid-blue ring-4 ring-background"
                    />

                    <time className="font-mono text-[11px] text-muted block">
                      {formatPostDate(post.createdAt)}
                    </time>

                    {post.caption && (
                      <p className="text-[15px] font-medium leading-relaxed text-foreground whitespace-pre-wrap">
                        {post.caption}
                      </p>
                    )}

                    {post.reactions.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        {post.reactions.map((r) => (
                          <span
                            key={r.emoji}
                            className={`inline-flex items-center gap-1 text-xs px-2.5 py-0.5 rounded-full border ${
                              r.reactedByMe
                                ? "bg-grid-blue-soft border-grid-blue/35 text-grid-blue font-semibold"
                                : "bg-surface-muted border-border text-foreground"
                            }`}
                          >
                            <span>{r.emoji}</span>
                            <span className="font-mono text-[10px]">
                              {r.count}
                            </span>
                          </span>
                        ))}
                      </div>
                    )}

                    {post.responses.length > 0 && (
                      <div className="pt-2.5 border-t border-border space-y-2">
                        {post.responses.map((r) => (
                          <div
                            key={r.id}
                            className="text-xs leading-relaxed flex items-start gap-2"
                          >
                            <Link
                              href={`/u/${encodeURIComponent(r.authorHandle || r.authorId)}`}
                              className="shrink-0 mt-0.5"
                            >
                              <MemberAvatar
                                seed={r.authorId}
                                name={r.authorName}
                                avatarUrl={r.authorAvatarUrl}
                                size="xs"
                              />
                            </Link>
                            <div className="min-w-0">
                              <Link
                                href={`/u/${encodeURIComponent(r.authorHandle || r.authorId)}`}
                                className="hover:underline"
                              >
                                <UserIdentity
                                  userId={r.authorId}
                                  name={r.authorName}
                                  initialStreak={r.authorStreak}
                                  size="xs"
                                  inline
                                  className="mr-1.5"
                                />
                              </Link>
                              <span className="text-foreground/85">
                                {r.body}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </article>
                ))}
              </div>
            )}
          </section>
        )}

        {/* Tab 2: All Habits & Activity Details */}
        {activeTab === "habits" && (
          <section className="space-y-4">
            {habits.length === 0 ? (
              <div className="club-panel p-8 text-center space-y-1.5">
                <p className="text-sm font-semibold">No active habits yet</p>
                <p className="text-xs text-muted">
                  {member.isSelf
                    ? "Set up your Core and Bonus habits on the Today tab."
                    : `${member.displayName} hasn't set up habits yet.`}
                </p>
              </div>
            ) : (
              <>
                {coreHabits.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted px-1">
                      Core · Streak-bearing ({coreHabits.length})
                    </p>
                    <div className="club-panel divide-y divide-border overflow-hidden">
                      {coreHabits.map((habit) => (
                        <HabitDetailRow key={habit.id} habit={habit} />
                      ))}
                    </div>
                  </div>
                )}

                {bonusHabits.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted px-1">
                      Bonus · Optional ({bonusHabits.length})
                    </p>
                    <div className="club-panel divide-y divide-border overflow-hidden">
                      {bonusHabits.map((habit) => (
                        <HabitDetailRow key={habit.id} habit={habit} />
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </section>
        )}

        {/* Tab 3: Full Personal Analytics */}
        {activeTab === "analytics" && analytics && (
          <AnalyticsView
            data={analytics}
            emptyMessage={`${member.displayName} hasn't logged any sessions yet.`}
          />
        )}
      </div>

      {/* Full-size Profile Photo Lightbox */}
      <AnimatePresence>
        {photoLightboxOpen && member.avatarUrl && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setPhotoLightboxOpen(false)}
            className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-6"
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.92, opacity: 0 }}
              transition={GRID_SPRING}
              onClick={(e) => e.stopPropagation()}
              className="relative max-w-[300px] w-full flex flex-col items-center gap-3"
            >
              <button
                type="button"
                onClick={() => setPhotoLightboxOpen(false)}
                aria-label="Close photo"
                className="self-end p-2 rounded-full bg-white/10 text-white hover:bg-white/20 transition"
              >
                <X className="w-4 h-4" />
              </button>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={member.avatarUrl}
                alt={member.displayName}
                className="w-64 h-64 rounded-full object-cover ring-4 ring-white/15 shadow-2xl"
              />
              <p className="text-sm font-semibold text-white">
                {member.displayName}{" "}
                <span className="font-mono text-xs text-white/60">
                  @{member.handle}
                </span>
              </p>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function HabitDetailRow({ habit }: { habit: MemberHabit }) {
  const isDone =
    habit.todayLog?.status === "completed" ||
    habit.todayLog?.status === "recovered";
  const isInProgress = habit.todayLog?.status === "in_progress";
  const progressText = formatTodayProgress(habit);

  return (
    <div className="p-4 space-y-2.5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
              isDone
                ? "bg-grid-blue text-white"
                : "bg-surface-muted text-grid-blue"
            }`}
          >
            {isDone ? (
              <Check className="w-4 h-4 stroke-[2.5]" />
            ) : (
              <ActivityIcon type={habit.activityType} />
            )}
          </span>
          <div className="min-w-0">
            <p className="text-sm font-semibold truncate">{habit.title}</p>
            <p className="text-[11px] font-mono text-muted">
              Target: {formatHabitTarget(habit)}
              {progressText ? ` · ${progressText}` : ""}
            </p>
          </div>
        </div>

        <span
          className={`text-[10px] font-semibold font-mono px-2 py-0.5 rounded-full shrink-0 border ${
            isDone
              ? "bg-grid-blue-soft border-grid-blue/35 text-grid-blue"
              : !habit.isDueToday
                ? "bg-transparent border-dashed border-border text-muted"
                : isInProgress
                  ? "bg-surface-muted border-border text-foreground"
                  : "bg-surface-muted border-transparent text-muted"
          }`}
        >
          {isDone
            ? "Done today"
            : !habit.isDueToday
              ? "Rest day"
              : isInProgress
                ? "In progress"
                : "Due today"}
        </span>
      </div>

      {/* 7-day weekly schedule dots */}
      <div className="flex items-center justify-between gap-2 pt-0.5">
        <div className="flex items-center gap-1">
          {DAY_LABELS.map((label, dow) => {
            const scheduled = habit.scheduledDays.includes(dow);
            return (
              <span
                key={`${habit.id}-dow-${dow}`}
                className={`w-6 h-6 rounded-md font-mono text-[10px] font-semibold flex items-center justify-center ${
                  scheduled
                    ? "bg-grid-blue-soft text-grid-blue border border-grid-blue/25"
                    : "bg-surface-muted/60 text-muted/45"
                }`}
              >
                {label}
              </span>
            );
          })}
        </div>
        <span className="inline-flex items-center gap-1 text-[10px] font-mono text-muted capitalize">
          <Clock className="w-3 h-3" />
          {habit.trackingMethod}
        </span>
      </div>
    </div>
  );
}

export default function MemberProfilePage({
  params,
}: {
  params: Promise<{ identifier: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="flex-1 flex items-center justify-center py-20 text-xs text-muted gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-grid-blue" />
          Loading profile...
        </div>
      }
    >
      <MemberProfileContent params={params} />
    </Suspense>
  );
}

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
import { ArrowLeft, BarChart3, Loader2, Lock, X } from "lucide-react";
import { AuthGate } from "@/components/AuthGate";
import { MemberAvatar } from "@/components/MemberAvatar";
import { GridLogo } from "@/components/GridLogo";
import { GRID_SPRING, StreakPill, UserIdentity } from "@/components/UserIdentity";
import { TimelineNavIcon } from "@/components/NavIcons";
import { AnalyticsView } from "@/components/PersonalAnalyticsPanel";
import { useLiveStreaks } from "@/components/LiveStreakProvider";
import {
  getCached,
  readPersistedCache,
  setCached,
} from "@/lib/client-cache";
import type { LiveStreakBadgeData } from "@/lib/live-streaks";
import type { MemberAnalyticsData } from "@/lib/member-analytics";

type ProfileTab = "timeline" | "analytics";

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
    statusText?: string;
    joinedAt: string;
    isSelf: boolean;
    liveStreak: LiveStreakBadgeData;
  };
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
              href="/circle"
              className="duo-btn-blue inline-flex items-center justify-center px-4 py-2 text-xs mt-1"
            >
              Back to Circle
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const { member, analytics, timeline = [] } = payload;

  return (
    <div className="flex flex-col">
      {/* Sticky Top Bar (no @handle in header) */}
      <header className="sticky top-0 z-30 bg-background/85 backdrop-blur-xl border-b border-border/70 px-4 pt-safe pb-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => router.back()}
            aria-label="Go back"
            className="p-1.5 -ml-1 rounded-full hover:bg-surface-muted transition shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="flex items-center gap-1.5">
            <GridLogo className="w-[18px] h-6 text-foreground" />
            <span className="text-xl font-bold tracking-[-0.04em]">GRID</span>
          </div>
        </div>

        <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted bg-surface-muted px-2.5 py-1 rounded-full">
          {member.isSelf ? "You" : "In Circle"}
        </span>
      </header>

      {/* Instagram-Style Member Hero */}
      <section className="px-5 pt-5 pb-4 space-y-3.5">
        <div className="flex items-center gap-5">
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
              className="w-20 h-20 text-xl ring-2 ring-border"
            />
          </button>

          <div className="flex-1 grid grid-cols-3 text-center">
            <button
              type="button"
              onClick={() => setActiveTab("timeline")}
              className="py-1 rounded-xl hover:bg-surface-muted/60 transition"
            >
              <p className="font-mono text-lg font-bold leading-none text-foreground">
                {timeline.length}
              </p>
              <p className="text-[11px] text-muted mt-1">Posts</p>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("analytics")}
              className="py-1 rounded-xl hover:bg-surface-muted/60 transition"
            >
              <p className="font-mono text-lg font-bold leading-none text-grid-blue">
                {analytics?.overview.currentStreak ??
                  member.liveStreak.currentStreak}
                d
              </p>
              <p className="text-[11px] text-muted mt-1">Streak</p>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("analytics")}
              className="py-1 rounded-xl hover:bg-surface-muted/60 transition"
            >
              <p className="font-mono text-lg font-bold leading-none text-foreground">
                {analytics?.overview.bestStreak ?? 0}d
              </p>
              <p className="text-[11px] text-muted mt-1">Best</p>
            </button>
          </div>
        </div>

        {/* Name + Streak Pill + @handle directly underneath */}
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <p className="text-base font-bold tracking-tight text-foreground truncate">
              {member.displayName}
            </p>
            <StreakPill
              streak={member.liveStreak.currentStreak}
              todayStatus={member.liveStreak.todayStatus}
              size="sm"
            />
          </div>
          <p className="text-xs font-mono text-muted">
            @{member.handle} · Joined {formatJoinedDate(member.joinedAt)}
          </p>
        </div>

        {/* Custom Status */}
        {member.statusText && (
          <div className="rounded-2xl border border-border/80 bg-surface/70 px-3.5 py-2.5 space-y-0.5">
            <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted">
              Status
            </p>
            <p className="text-xs text-foreground leading-relaxed whitespace-pre-wrap break-words">
              {member.statusText}
            </p>
          </div>
        )}
      </section>

      {/* 2-Tab Underline Row: Timeline & Analytics only */}
      <div className="border-y border-border bg-surface/60 grid grid-cols-2">
        {(
          [
            {
              id: "timeline" as const,
              label: "Timeline",
              renderIcon: (active: boolean) => (
                <TimelineNavIcon active={active} className="w-[18px] h-[18px]" />
              ),
            },
            {
              id: "analytics" as const,
              label: "Analytics",
              renderIcon: () => <BarChart3 className="w-[18px] h-[18px]" />,
            },
          ] as const
        ).map(({ id, label, renderIcon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`relative py-3 flex items-center justify-center gap-2 text-xs font-semibold transition-colors ${
                active
                  ? "text-grid-blue"
                  : "text-muted hover:text-foreground"
              }`}
            >
              {renderIcon(active)}
              <span>{label}</span>
              {active && (
                <motion.span
                  layoutId="member-profile-subtab"
                  transition={GRID_SPRING}
                  className="absolute bottom-0 left-4 right-4 h-[2.5px] rounded-full bg-grid-blue"
                />
              )}
            </button>
          );
        })}
      </div>

      {/* Tab Content */}
      <div className="px-4 py-4 space-y-4">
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

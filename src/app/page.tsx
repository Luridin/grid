"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  CheckCheck,
  CheckCircle2,
  Loader2,
  Plus,
  RotateCcw,
  Send,
  Trash2,
  X,
} from "lucide-react";
import { AuthGate } from "@/components/AuthGate";
import { useLiveStreaks } from "@/components/LiveStreakProvider";
import { UserIdentity } from "@/components/UserIdentity";
import { MemberAvatar } from "@/components/MemberAvatar";
import { GridLogo } from "@/components/GridLogo";
import { ActivityBellButton } from "@/components/ActivityDrawer";
import { ConfirmSheet } from "@/components/ConfirmSheet";
import { FeedSkeleton } from "@/components/GridSkeletons";
import {
  getCached,
  readPersistedCache,
  setCached,
} from "@/lib/client-cache";
import { playHabitPop } from "@/lib/sound";
import { triggerFirstTimeTourIfNeeded } from "@/lib/guided-tour";
import { useTextInputFocused } from "@/lib/use-input-focused";
import {
  filterPostsByLocalSeen,
  recordPostsSeen,
} from "@/lib/seen-posts";
import type { LiveStreakBadgeData } from "@/lib/live-streaks";

type FeedReaction = {
  emoji: string;
  count: number;
  reactedByMe: boolean;
};

type FeedResponse = {
  id: string;
  authorId: string;
  authorName: string;
  authorAvatarUrl?: string | null;
  authorStreak?: LiveStreakBadgeData;
  body: string;
  createdAt: string;
};

type FeedPost = {
  id: string;
  authorId: string;
  authorName: string;
  authorHandle: string;
  authorAvatarUrl?: string | null;
  authorStreak?: LiveStreakBadgeData;
  isMine: boolean;
  kind: "photo" | "checkin";
  caption: string;
  audience: "all_friends" | "close_circle";
  hasMedia: boolean;
  createdAt: string;
  reactions?: FeedReaction[];
  responses: FeedResponse[];
};

type FeedPayload = {
  authenticated: boolean;
  profile?: {
    id?: string;
    display_name: string;
    handle: string;
    circle_id: string;
    avatarUrl?: string | null;
  };
  friendCount?: number;
  seenRecentCount?: number;
  showingSeen?: boolean;
  liveStreaks?: Record<string, LiveStreakBadgeData>;
  posts?: FeedPost[];
};

const QUICK_REACTIONS = ["🔥", "💪", "👏", "⚡"] as const;
const SWIPE_DISTANCE_PX = 42;
const SWIPE_FLICK_MIN_PX = 20;
const SWIPE_FLICK_VELOCITY = 0.28;
const INPUT_SELECTOR = "input, textarea, select";
const CLICKABLE_SELECTOR =
  'input, textarea, select, button, a, label, [role="button"]';

function formatRelativeTime(iso: string) {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.max(0, Math.floor(diffMs / 60000));
  if (mins < 1) return "now";
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  return `${days}d`;
}

function isMilestoneOrHighlight(caption: string): boolean {
  return /perfect day|streak|milestone|completed/i.test(caption);
}

function FeedPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const pinPostId = searchParams.get("post")?.trim() || null;

  const { hydrateStreaks } = useLiveStreaks();
  const cachedFeed = getCached<FeedPayload>("feed");
  const initialFiltered = cachedFeed?.posts
    ? filterPostsByLocalSeen(
        cachedFeed.profile?.id,
        cachedFeed.posts,
        pinPostId
      )
    : { posts: [], filteredOutCount: 0 };

  const [loading, setLoading] = useState(!cachedFeed);
  const [authenticated, setAuthenticated] = useState(
    Boolean(cachedFeed?.authenticated)
  );
  const [myProfile, setMyProfile] = useState<{
    id?: string;
    display_name: string;
    avatarUrl?: string | null;
  } | null>(cachedFeed?.profile ?? null);
  const [friendCount, setFriendCount] = useState(cachedFeed?.friendCount ?? 0);
  const [posts, setPosts] = useState<FeedPost[]>(initialFiltered.posts);
  const [seenRecentCount, setSeenRecentCount] = useState(
    (cachedFeed?.seenRecentCount ?? 0) + initialFiltered.filteredOutCount
  );
  const [reviewingSeen, setReviewingSeen] = useState(false);
  const [loadingRecent, setLoadingRecent] = useState(false);
  const [currentIndex, setCurrentIndex] = useState(0);
  const sessionSeenIdsRef = useRef<Set<string>>(new Set());

  const screenRef = useRef<HTMLDivElement | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const backCardRef = useRef<HTMLDivElement | null>(null);
  const animatingRef = useRef(false);
  const optimisticCounterRef = useRef(0);

  const navRef = useRef({
    canGoPrev: false,
    canGoNext: false,
    postsLength: 0,
    composerOpen: false,
    inputFocused: false,
  });

  const inputFocused = useTextInputFocused();
  const [composerOpen, setComposerOpen] = useState(false);
  const [caption, setCaption] = useState("");
  const [publishing, setPublishing] = useState(false);
  const [publishError, setPublishError] = useState<string | null>(null);
  const [deletingPostId, setDeletingPostId] = useState<string | null>(null);
  const [confirmDeletePostId, setConfirmDeletePostId] = useState<string | null>(
    null
  );
  const [feedError, setFeedError] = useState<string | null>(null);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});

  const loadFeed = useCallback(
    async (opts?: { includeSeen?: boolean }) => {
      const wantSeen = Boolean(opts?.includeSeen);
      try {
        const params = new URLSearchParams();
        if (wantSeen) params.set("includeSeen", "1");
        if (pinPostId && !wantSeen) params.set("post", pinPostId);
        const qs = params.toString();
        const req = fetch(qs ? `/api/feed?${qs}` : "/api/feed", {
          cache: "no-store",
        });

        await Promise.resolve();
        if (!wantSeen) {
          const persisted = readPersistedCache<FeedPayload>("feed");
          if (persisted?.authenticated) {
            const localPruned = filterPostsByLocalSeen(
              persisted.profile?.id,
              persisted.posts ?? [],
              pinPostId
            );
            setAuthenticated(true);
            setMyProfile(persisted.profile ?? null);
            setFriendCount(persisted.friendCount ?? 0);
            setSeenRecentCount(
              (persisted.seenRecentCount ?? 0) + localPruned.filteredOutCount
            );
            if (persisted.liveStreaks) {
              hydrateStreaks(persisted.liveStreaks);
            }
            setPosts(localPruned.posts);
            setLoading(false);
          }
        }

        const res = await req;
        const data = (await res.json()) as FeedPayload;
        if (!data.authenticated) {
          setAuthenticated(false);
          setLoading(false);
          return;
        }

        const userId = data.profile?.id;
        const rawPosts = data.posts ?? [];
        const localPruned = wantSeen
          ? { posts: rawPosts, filteredOutCount: 0 }
          : filterPostsByLocalSeen(userId, rawPosts, pinPostId);

        const resolvedSeenCount =
          (data.seenRecentCount ?? 0) + localPruned.filteredOutCount;

        if (!wantSeen && !pinPostId) {
          setCached("feed", {
            ...data,
            posts: localPruned.posts,
            seenRecentCount: resolvedSeenCount,
          });
        }

        setAuthenticated(true);
        triggerFirstTimeTourIfNeeded();
        setMyProfile(data.profile ?? null);
        setFriendCount(data.friendCount ?? 0);
        setSeenRecentCount(resolvedSeenCount);
        setReviewingSeen(wantSeen);
        if (data.liveStreaks) {
          hydrateStreaks(data.liveStreaks);
        }
        setPosts(localPruned.posts);
        setCurrentIndex((idx) =>
          wantSeen ? 0 : Math.min(idx, localPruned.posts.length)
        );
      } finally {
        setLoading(false);
      }
    },
    [hydrateStreaks, pinPostId]
  );

  useEffect(() => {
    void loadFeed();
  }, [loadFeed]);

  // Mark each unseen card as seen once it settles in view, while keeping the
  // current session's deck stable until the user leaves or reloads.
  useEffect(() => {
    if (loading || !authenticated || reviewingSeen) return;
    if (posts.length === 0) return;

    // Reached the "All caught up" card at the end of the unseen deck:
    // advance the seenBefore watermark to the newest post's timestamp.
    if (currentIndex >= posts.length) {
      const newestCreatedAt = posts[0]?.createdAt ?? null;
      const allIds = posts.map((p) => p.id);
      for (const id of allIds) {
        sessionSeenIdsRef.current.add(id);
      }
      recordPostsSeen(myProfile?.id, allIds, {
        seenBefore: newestCreatedAt,
        immediate: true,
      });
      return;
    }

    const active = posts[currentIndex];
    if (!active) return;

    const timer = window.setTimeout(() => {
      sessionSeenIdsRef.current.add(active.id);
      const isLastUnseen = currentIndex === posts.length - 1;
      recordPostsSeen(myProfile?.id, [active.id], {
        seenBefore: isLastUnseen ? (posts[0]?.createdAt ?? null) : null,
      });
    }, 380);

    return () => window.clearTimeout(timer);
  }, [
    authenticated,
    currentIndex,
    loading,
    myProfile?.id,
    posts,
    reviewingSeen,
  ]);

  const canGoPrev = currentIndex > 0;
  const canGoNext = posts.length > 0 && currentIndex < posts.length;

  useEffect(() => {
    navRef.current = {
      canGoPrev,
      canGoNext,
      postsLength: posts.length,
      composerOpen,
      inputFocused,
    };
  }, [canGoPrev, canGoNext, posts.length, composerOpen, inputFocused]);

  const applyCardTransform = useCallback((dx: number, animated: boolean) => {
    const card = cardRef.current;
    const back = backCardRef.current;
    if (card) {
      card.style.transition = animated
        ? "transform 240ms cubic-bezier(0.22, 1, 0.36, 1), opacity 240ms ease-out"
        : "none";
      const rotation = Math.max(-10, Math.min(10, dx * 0.032));
      card.style.transform = `translate3d(${dx}px, 0, 0) rotate(${rotation}deg)`;
      card.style.opacity = "1";
    }
    if (back) {
      const progress = Math.min(1, Math.abs(dx) / 140);
      back.style.transition = animated
        ? "transform 240ms cubic-bezier(0.22, 1, 0.36, 1), opacity 240ms ease-out"
        : "none";
      back.style.transform = `scale(${0.95 + progress * 0.05}) translate3d(0, ${8 - progress * 8}px, 0)`;
      back.style.opacity = `${0.5 + progress * 0.45}`;
    }
  }, []);

  const commitTransition = useCallback((direction: "next" | "prev") => {
    if (animatingRef.current) return;
    const {
      canGoNext: allowNext,
      canGoPrev: allowPrev,
      postsLength,
    } = navRef.current;

    if (direction === "next" && !allowNext) return;
    if (direction === "prev" && !allowPrev) return;

    animatingRef.current = true;
    const card = cardRef.current;
    const back = backCardRef.current;
    const exitX = direction === "next" ? -460 : 460;
    const exitRot = direction === "next" ? -10 : 10;

    if (card) {
      card.style.transition =
        "transform 200ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease-out";
      card.style.transform = `translate3d(${exitX}px, 0, 0) rotate(${exitRot}deg)`;
      card.style.opacity = "0";
    }
    if (back) {
      back.style.transition =
        "transform 200ms cubic-bezier(0.22, 1, 0.36, 1), opacity 200ms ease-out";
      back.style.transform = "scale(1) translate3d(0, 0, 0)";
      back.style.opacity = "1";
    }

    window.setTimeout(() => {
      setCurrentIndex((prev) =>
        direction === "next"
          ? Math.min(prev + 1, postsLength)
          : Math.max(prev - 1, 0)
      );

      requestAnimationFrame(() => {
        const nextCard = cardRef.current;
        const nextBack = backCardRef.current;
        if (nextCard) {
          const enterFromX = direction === "next" ? 18 : -18;
          nextCard.style.transition = "none";
          nextCard.style.transform = `translate3d(${enterFromX}px, 0, 0) scale(0.97)`;
          nextCard.style.opacity = "0.75";
          void nextCard.offsetWidth;
          nextCard.style.transition =
            "transform 220ms cubic-bezier(0.22, 1, 0.36, 1), opacity 200ms ease-out";
          nextCard.style.transform = "translate3d(0, 0, 0) scale(1)";
          nextCard.style.opacity = "1";
        }
        if (nextBack) {
          nextBack.style.transition = "none";
          nextBack.style.transform = "scale(0.95) translate3d(0, 8px, 0)";
          nextBack.style.opacity = "0.5";
        }
        window.setTimeout(() => {
          animatingRef.current = false;
        }, 160);
      });
    }, 185);
  }, []);

  useEffect(() => {
    const el = screenRef.current;
    if (!el || loading || !authenticated) return;

    let tracking = false;
    let lockedAxis: "horizontal" | "vertical" | null = null;
    let startX = 0;
    let startY = 0;
    let startTime = 0;
    let lastDx = 0;

    function startGesture(
      x: number,
      y: number,
      target: EventTarget | null,
      isMouse: boolean
    ) {
      if (
        animatingRef.current ||
        navRef.current.composerOpen ||
        navRef.current.inputFocused
      ) {
        return;
      }
      if (navRef.current.postsLength === 0) return;

      const elem = target instanceof Element ? target : null;
      if (elem && elem.closest(isMouse ? CLICKABLE_SELECTOR : INPUT_SELECTOR)) {
        return;
      }

      tracking = true;
      lockedAxis = null;
      startX = x;
      startY = y;
      startTime = performance.now();
      lastDx = 0;
    }

    function moveGesture(x: number, y: number, preventDefault?: () => void) {
      if (!tracking) return;
      const dx = x - startX;
      const dy = y - startY;

      if (!lockedAxis) {
        const absX = Math.abs(dx);
        const absY = Math.abs(dy);
        if (absX < 7 && absY < 7) return;

        if (absX >= absY * 1.05) {
          lockedAxis = "horizontal";
        } else {
          lockedAxis = "vertical";
          tracking = false;
          return;
        }
      }

      if (lockedAxis === "horizontal") {
        preventDefault?.();
        const { canGoNext: allowNext, canGoPrev: allowPrev } = navRef.current;
        const resisting = (dx < 0 && !allowNext) || (dx > 0 && !allowPrev);
        lastDx = dx;
        applyCardTransform(resisting ? dx * 0.24 : dx, false);
      }
    }

    function endGesture() {
      if (!tracking) return;
      const wasHorizontal = lockedAxis === "horizontal";
      const dx = lastDx;
      const elapsed = Math.max(1, performance.now() - startTime);
      const velocity = Math.abs(dx) / elapsed;

      tracking = false;
      lockedAxis = null;
      lastDx = 0;

      if (!wasHorizontal) return;

      const shouldCommit =
        Math.abs(dx) >= SWIPE_DISTANCE_PX ||
        (Math.abs(dx) >= SWIPE_FLICK_MIN_PX &&
          velocity >= SWIPE_FLICK_VELOCITY);

      const { canGoNext: allowNext, canGoPrev: allowPrev } = navRef.current;

      if (shouldCommit && dx < 0 && allowNext) {
        commitTransition("next");
      } else if (shouldCommit && dx > 0 && allowPrev) {
        commitTransition("prev");
      } else {
        applyCardTransform(0, true);
      }
    }

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      const t = e.touches[0];
      startGesture(t.clientX, t.clientY, e.target, false);
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!tracking || e.touches.length !== 1) return;
      const t = e.touches[0];
      moveGesture(t.clientX, t.clientY, () => {
        if (e.cancelable) e.preventDefault();
      });
    };

    const onTouchEnd = () => endGesture();
    const onTouchCancel = () => endGesture();

    const onMouseDown = (e: MouseEvent) => {
      if (e.button !== 0) return;
      startGesture(e.clientX, e.clientY, e.target, true);
    };
    const onMouseMove = (e: MouseEvent) => {
      if (!tracking) return;
      moveGesture(e.clientX, e.clientY);
    };
    const onMouseUp = () => endGesture();

    el.addEventListener("touchstart", onTouchStart, { passive: true });
    el.addEventListener("touchmove", onTouchMove, { passive: false });
    el.addEventListener("touchend", onTouchEnd, { passive: true });
    el.addEventListener("touchcancel", onTouchCancel, { passive: true });
    el.addEventListener("mousedown", onMouseDown);
    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);

    return () => {
      el.removeEventListener("touchstart", onTouchStart);
      el.removeEventListener("touchmove", onTouchMove);
      el.removeEventListener("touchend", onTouchEnd);
      el.removeEventListener("touchcancel", onTouchCancel);
      el.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
    };
  }, [authenticated, loading, applyCardTransform, commitTransition]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (composerOpen) return;
      const target = e.target as HTMLElement | null;
      if (target && target.closest(INPUT_SELECTOR)) return;
      if (e.key === "ArrowRight") {
        e.preventDefault();
        commitTransition("next");
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        commitTransition("prev");
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [composerOpen, commitTransition]);

  async function handlePublish(e: React.FormEvent) {
    e.preventDefault();
    setPublishError(null);
    if (!caption.trim()) {
      setPublishError("Write a short note first.");
      return;
    }

    setPublishing(true);
    try {
      const formData = new FormData();
      formData.append("kind", "checkin");
      formData.append("caption", caption.trim());
      formData.append("audience", "all_friends");

      const res = await fetch("/api/posts", {
        method: "POST",
        body: formData,
      });

      const data = (await res.json()) as {
        ok?: boolean;
        id?: string;
        error?: string;
      };
      if (!res.ok) {
        setPublishError(data.error || "Could not publish post.");
        setPublishing(false);
        return;
      }

      const trimmedCaption = caption.trim();
      setCaption("");
      setComposerOpen(false);
      setReviewingSeen(false);
      setCurrentIndex(0);

      if (data.id) {
        const createdPost: FeedPost = {
          id: data.id,
          authorId: myProfile?.id ?? "",
          authorName: myProfile?.display_name ?? "You",
          authorHandle: "",
          authorAvatarUrl: myProfile?.avatarUrl ?? null,
          isMine: true,
          kind: "checkin",
          caption: trimmedCaption,
          audience: "all_friends",
          hasMedia: false,
          createdAt: new Date().toISOString(),
          reactions: [],
          responses: [],
        };
        setPosts((prev) => [
          createdPost,
          ...prev.filter((p) => p.id !== createdPost.id),
        ]);
      } else {
        await loadFeed();
      }
    } catch {
      setPublishError("Network error while publishing.");
    } finally {
      setPublishing(false);
    }
  }

  async function handleDeletePost(postId: string) {
    setFeedError(null);
    setDeletingPostId(postId);
    try {
      const res = await fetch(`/api/posts/${postId}`, { method: "DELETE" });
      if (res.ok) {
        setPosts((prev) => {
          const next = prev.filter((p) => p.id !== postId);
          setCurrentIndex((idx) => Math.min(idx, next.length));
          return next;
        });
        setConfirmDeletePostId(null);
      } else {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setFeedError(data.error || "Could not delete post.");
      }
    } catch {
      setFeedError("Network error while deleting post.");
    } finally {
      setDeletingPostId(null);
    }
  }

  async function sendResponse(postId: string, bodyText: string) {
    const text = bodyText.trim();
    if (!text) return;

    optimisticCounterRef.current += 1;
    const optimisticId = `optimistic-${optimisticCounterRef.current}`;
    const optimisticReply: FeedResponse = {
      id: optimisticId,
      authorId: myProfile?.id ?? "",
      authorName: myProfile?.display_name ?? "You",
      authorAvatarUrl: myProfile?.avatarUrl ?? null,
      body: text,
      createdAt: new Date().toISOString(),
    };

    setPosts((prev) =>
      prev.map((p) =>
        p.id === postId
          ? { ...p, responses: [...p.responses, optimisticReply] }
          : p
      )
    );

    const res = await fetch(`/api/posts/${postId}/responses`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ body: text }),
    });
    if (!res.ok) {
      setPosts((prev) =>
        prev.map((p) =>
          p.id === postId
            ? {
                ...p,
                responses: p.responses.filter((r) => r.id !== optimisticId),
              }
            : p
        )
      );
    } else {
      const data = (await res.json().catch(() => ({}))) as { id?: string };
      if (data.id) {
        setPosts((prev) =>
          prev.map((p) =>
            p.id === postId
              ? {
                  ...p,
                  responses: p.responses.map((r) =>
                    r.id === optimisticId ? { ...r, id: data.id! } : r
                  ),
                }
              : p
          )
        );
      }
    }
  }

  async function handleReply(postId: string) {
    const text = (replyDrafts[postId] ?? "").trim();
    if (!text) return;
    setReplyDrafts((prev) => ({ ...prev, [postId]: "" }));
    await sendResponse(postId, text);
  }

  async function handleQuickReaction(postId: string, emoji: string) {
    playHabitPop();

    // 0ms optimistic grouped reaction toggle
    setPosts((prev) =>
      prev.map((p) => {
        if (p.id !== postId) return p;
        const current = p.reactions ?? [];
        const existing = current.find((r) => r.emoji === emoji);
        let nextReactions: FeedReaction[];
        if (existing) {
          if (existing.reactedByMe) {
            nextReactions =
              existing.count <= 1
                ? current.filter((r) => r.emoji !== emoji)
                : current.map((r) =>
                    r.emoji === emoji
                      ? { ...r, count: r.count - 1, reactedByMe: false }
                      : r
                  );
          } else {
            nextReactions = current.map((r) =>
              r.emoji === emoji
                ? { ...r, count: r.count + 1, reactedByMe: true }
                : r
            );
          }
        } else {
          nextReactions = [
            ...current,
            { emoji, count: 1, reactedByMe: true },
          ];
        }
        return { ...p, reactions: nextReactions };
      })
    );

    const res = await fetch(`/api/posts/${postId}/reactions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ emoji }),
    });
    if (!res.ok) {
      void loadFeed();
    }
  }

  if (loading) {
    return <FeedSkeleton />;
  }

  if (!authenticated) {
    return <AuthGate />;
  }

  const audienceLabel =
    friendCount === 1 ? "1 friend" : `${friendCount} friends`;
  const isCaughtUpCard = posts.length > 0 && currentIndex >= posts.length;
  const activePost = !isCaughtUpCard ? posts[currentIndex] : null;
  const hasCardBehind = posts.length > 0 && currentIndex < posts.length;
  const isHighlightCard = activePost
    ? isMilestoneOrHighlight(activePost.caption)
    : false;
  const totalRecentCount = reviewingSeen
    ? posts.length
    : seenRecentCount + posts.length;
  const isAllCaughtUpEmpty = !reviewingSeen && posts.length === 0 && seenRecentCount > 0;

  function handleMarkAllSeen() {
    playHabitPop();
    const allIds = posts.map((p) => p.id);
    for (const id of allIds) {
      sessionSeenIdsRef.current.add(id);
    }
    recordPostsSeen(myProfile?.id, allIds, {
      seenBefore: posts[0]?.createdAt ?? new Date().toISOString(),
      immediate: true,
    });
    if (pinPostId) {
      router.replace("/", { scroll: false });
    }
    setCurrentIndex(posts.length);
  }

  async function handleReviewRecent() {
    playHabitPop();
    setLoadingRecent(true);
    try {
      await loadFeed({ includeSeen: true });
    } finally {
      setLoadingRecent(false);
    }
  }

  function handleExitReview() {
    playHabitPop();
    setReviewingSeen(false);
    setSeenRecentCount(Math.max(seenRecentCount, posts.length));
    setPosts([]);
    setCurrentIndex(0);
    if (pinPostId) {
      router.replace("/", { scroll: false });
    }
  }

  return (
    <div
      ref={screenRef}
      className="flex flex-col min-h-[calc(100dvh-5.5rem)] overflow-x-hidden overscroll-x-none select-none"
    >
      {/* Crisp Wordmark Header */}
      <header className="sticky top-0 z-30 bg-background/85 backdrop-blur-xl border-b border-border/70 px-5 pt-safe pb-3 flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => void loadFeed()}
          aria-label="Grid Home"
          className="flex items-center gap-1.5 active:opacity-80 transition"
        >
          <GridLogo className="w-[18px] h-6 text-foreground" />
          <h1 className="text-xl font-bold tracking-[-0.04em]">GRID</h1>
        </button>

        <div className="flex items-center gap-2">
          <ActivityBellButton />
        </div>
      </header>

      <div className="flex-1 flex flex-col px-4 pt-4 pb-20 gap-3">
        {feedError && (
          <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl p-3">
            {feedError}
          </p>
        )}

        {posts.length === 0 && !isAllCaughtUpEmpty ? (
          <div className="my-auto rounded-3xl bg-obsidian text-white bg-dot-grid-dark p-8 text-center space-y-3 border border-white/10">
            <p className="text-lg font-bold tracking-tight">Quiet circle</p>
            <p className="text-xs text-white/60 leading-relaxed max-w-[240px] mx-auto">
              Drop a quick update or invite friends from your Circle tab.
            </p>
            <button
              type="button"
              onClick={() => setComposerOpen(true)}
              className="duo-btn-blue px-5 py-2.5 text-xs mt-1"
            >
              Write first post
            </button>
          </div>
        ) : isAllCaughtUpEmpty ? (
          <div className="my-auto rounded-3xl bg-obsidian text-white bg-dot-grid-dark border border-white/10 min-h-[420px] p-8 flex flex-col items-center justify-center text-center space-y-5 shadow-[0_18px_40px_rgba(11,13,17,0.22)]">
            <div className="w-14 h-14 rounded-2xl bg-grid-blue text-white flex items-center justify-center shadow-[0_0_24px_rgba(37,99,235,0.45)]">
              <CheckCircle2 className="w-7 h-7" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-xl font-bold tracking-tight">
                All caught up
              </h2>
              <p className="text-xs text-white/60 max-w-[230px] mx-auto leading-relaxed">
                No new updates from your circle since your last check-in.
              </p>
            </div>
            <button
              type="button"
              disabled={loadingRecent}
              onClick={() => void handleReviewRecent()}
              className="inline-flex items-center gap-1.5 rounded-full bg-white/10 hover:bg-white/15 border border-white/15 px-4 py-2 text-xs font-semibold text-white transition disabled:opacity-50"
            >
              {loadingRecent ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RotateCcw className="w-3.5 h-3.5" />
              )}
              Review recent ({totalRecentCount})
            </button>
          </div>
        ) : (
          <div className="relative flex-1 flex flex-col justify-center gap-2.5">
            {!isCaughtUpCard && posts.length > 0 && (
              <div className="flex items-center justify-between px-1">
                <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold text-muted">
                  <span className="w-1.5 h-1.5 rounded-full bg-grid-blue" />
                  {reviewingSeen ? "RECENT" : "UNSEEN"} · {currentIndex + 1} /{" "}
                  {posts.length}
                </span>

                {reviewingSeen ? (
                  <button
                    type="button"
                    onClick={handleExitReview}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-grid-blue hover:underline"
                  >
                    <CheckCheck className="w-3.5 h-3.5" />
                    Done reviewing
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleMarkAllSeen}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-muted hover:text-grid-blue transition"
                  >
                    <CheckCheck className="w-3.5 h-3.5" />
                    {posts.length > 1 ? "Mark all seen" : "Dismiss"}
                  </button>
                )}
              </div>
            )}

            <div className="relative">
            {hasCardBehind && (
              <div
                ref={backCardRef}
                aria-hidden="true"
                style={{
                  transform: "scale(0.95) translate3d(0, 8px, 0)",
                  opacity: 0.5,
                }}
                className="absolute inset-x-3 top-3 bottom-1 rounded-3xl bg-surface border border-border pointer-events-none will-change-transform"
              />
            )}

            <div
              ref={cardRef}
              className="relative z-10 w-full cursor-grab active:cursor-grabbing will-change-transform"
            >
              {isCaughtUpCard ? (
                <div className="rounded-3xl bg-obsidian text-white bg-dot-grid-dark border border-white/10 min-h-[460px] p-8 flex flex-col items-center justify-center text-center space-y-5 shadow-[0_18px_40px_rgba(11,13,17,0.22)]">
                  <div className="w-14 h-14 rounded-2xl bg-grid-blue text-white flex items-center justify-center shadow-[0_0_24px_rgba(37,99,235,0.45)]">
                    <CheckCircle2 className="w-7 h-7" />
                  </div>
                  <div className="space-y-1.5">
                    <h2 className="text-xl font-bold tracking-tight">
                      All caught up
                    </h2>
                    <p className="text-xs text-white/55 font-mono">
                      {reviewingSeen
                        ? `${posts.length} recent ${posts.length === 1 ? "update" : "updates"} reviewed`
                        : `${posts.length} new ${posts.length === 1 ? "update" : "updates"} viewed`}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => setCurrentIndex(0)}
                      className="inline-flex items-center gap-1.5 rounded-full bg-white/10 hover:bg-white/15 border border-white/15 px-4 py-2 text-xs font-semibold text-white transition"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      {reviewingSeen ? "Back to first" : "Revisit these"}
                    </button>
                    {!reviewingSeen && totalRecentCount > posts.length && (
                      <button
                        type="button"
                        disabled={loadingRecent}
                        onClick={() => void handleReviewRecent()}
                        className="inline-flex items-center gap-1.5 rounded-full bg-white/6 hover:bg-white/12 border border-white/12 px-4 py-2 text-xs font-medium text-white/80 transition disabled:opacity-50"
                      >
                        {loadingRecent && (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        )}
                        All recent ({totalRecentCount})
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                activePost && (
                  <article
                    key={activePost.id}
                    className="bg-surface border border-border rounded-3xl overflow-hidden flex flex-col min-h-[420px] max-h-[calc(100dvh-226px)] shadow-[0_14px_34px_rgba(11,13,17,0.1)]"
                  >
                    {/* Expressive Moment Hero Canvas */}
                    <div
                      className={`p-5 flex flex-col justify-between min-h-[240px] ${
                        isHighlightCard
                          ? "bg-obsidian text-white bg-dot-grid-dark"
                          : "bg-surface bg-dot-grid-light border-b border-border"
                      }`}
                    >
                      {/* Author Header */}
                      <div className="flex items-center justify-between gap-2">
                        <Link
                          href={`/u/${encodeURIComponent(activePost.authorHandle || activePost.authorId)}`}
                          className="flex items-center gap-2.5 min-w-0 group"
                        >
                          <MemberAvatar
                            seed={activePost.authorId}
                            name={activePost.authorName}
                            handle={activePost.authorHandle}
                            avatarUrl={activePost.authorAvatarUrl}
                            size="sm"
                            className="group-hover:ring-grid-blue transition"
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <UserIdentity
                                userId={activePost.authorId}
                                name={activePost.authorName}
                                initialStreak={activePost.authorStreak}
                                size="sm"
                                className={
                                  isHighlightCard
                                    ? "[&_span:first-child]:text-white"
                                    : ""
                                }
                              />
                            </div>
                            <p
                              className={`text-[11px] font-mono ${
                                isHighlightCard
                                  ? "text-white/55"
                                  : "text-muted"
                              }`}
                            >
                              {formatRelativeTime(activePost.createdAt)}
                            </p>
                          </div>
                        </Link>

                        {activePost.isMine && (
                          <button
                            type="button"
                            disabled={deletingPostId === activePost.id}
                            onClick={() =>
                              setConfirmDeletePostId(activePost.id)
                            }
                            aria-label="Delete post"
                            className={`p-1.5 rounded-lg transition disabled:opacity-40 ${
                              isHighlightCard
                                ? "text-white/50 hover:text-red-400"
                                : "text-muted hover:text-red-600"
                            }`}
                          >
                            {deletingPostId === activePost.id ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              <Trash2 className="w-4 h-4" />
                            )}
                          </button>
                        )}
                      </div>

                      {/* Bold Editorial Post Copy */}
                      <div className="py-6">
                        <p
                          className={`whitespace-pre-wrap tracking-[-0.02em] ${
                            activePost.caption.length <= 120
                              ? "text-[22px] font-semibold leading-[1.32]"
                              : "text-[16px] font-medium leading-relaxed"
                          } ${isHighlightCard ? "text-white" : "text-foreground"}`}
                        >
                          {activePost.caption}
                        </p>
                      </div>

                      {/* Grouped Toggleable Quick Reactions */}
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {QUICK_REACTIONS.map((emoji) => {
                          const stat = (activePost.reactions ?? []).find(
                            (r) => r.emoji === emoji
                          );
                          const active = Boolean(stat?.reactedByMe);
                          const count = stat?.count ?? 0;
                          return (
                            <button
                              key={emoji}
                              type="button"
                              onClick={() =>
                                void handleQuickReaction(activePost.id, emoji)
                              }
                              className={`px-3 py-1 rounded-full text-sm inline-flex items-center gap-1.5 border transition active:scale-90 ${
                                active
                                  ? "bg-grid-blue text-white border-grid-blue font-semibold"
                                  : isHighlightCard
                                    ? "bg-white/10 hover:bg-white/20 border-white/10 text-white"
                                    : "bg-surface-muted hover:bg-grid-blue-soft border-border text-foreground"
                              }`}
                            >
                              <span>{emoji}</span>
                              {count > 0 && (
                                <span className="font-mono text-[11px] leading-none">
                                  {count}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Compact Comments Section */}
                    <div className="flex-1 overflow-y-auto px-4 py-3 space-y-2 bg-surface">
                      {activePost.responses.length === 0 ? (
                        <p className="text-xs text-muted py-1">
                          Tap a reaction above or write a note below.
                        </p>
                      ) : (
                        activePost.responses.map((reply) => (
                          <div
                            key={reply.id}
                            className="text-xs leading-relaxed flex items-start justify-between gap-2 py-1"
                          >
                            <div className="flex items-start gap-2 min-w-0">
                              {reply.authorId ? (
                                <Link
                                  href={`/u/${encodeURIComponent(reply.authorId)}`}
                                  className="shrink-0 mt-0.5"
                                >
                                  <MemberAvatar
                                    seed={reply.authorId}
                                    name={reply.authorName}
                                    avatarUrl={reply.authorAvatarUrl}
                                    size="xs"
                                  />
                                </Link>
                              ) : (
                                <MemberAvatar
                                  seed={reply.authorId}
                                  name={reply.authorName}
                                  avatarUrl={reply.authorAvatarUrl}
                                  size="xs"
                                  className="mt-0.5"
                                />
                              )}
                              <div className="min-w-0">
                                {reply.authorId ? (
                                  <Link
                                    href={`/u/${encodeURIComponent(reply.authorId)}`}
                                    className="hover:underline"
                                  >
                                    <UserIdentity
                                      userId={reply.authorId}
                                      name={reply.authorName}
                                      initialStreak={reply.authorStreak}
                                      size="xs"
                                      inline
                                      className="mr-1.5"
                                    />
                                  </Link>
                                ) : (
                                  <UserIdentity
                                    userId={reply.authorId}
                                    name={reply.authorName}
                                    initialStreak={reply.authorStreak}
                                    size="xs"
                                    inline
                                    className="mr-1.5"
                                  />
                                )}
                                <span className="text-foreground/90">
                                  {reply.body}
                                </span>
                              </div>
                            </div>
                            <span className="font-mono text-[10px] text-muted shrink-0 mt-0.5">
                              {formatRelativeTime(reply.createdAt)}
                            </span>
                          </div>
                        ))
                      )}
                    </div>

                    {/* Sleek Reply Input */}
                    <div className="border-t border-border bg-surface-muted/40 px-4 py-2.5 shrink-0">
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={replyDrafts[activePost.id] ?? ""}
                          onChange={(e) =>
                            setReplyDrafts((prev) => ({
                              ...prev,
                              [activePost.id]: e.target.value,
                            }))
                          }
                          onKeyDown={(e) => {
                            if (e.key === "Enter")
                              void handleReply(activePost.id);
                          }}
                          placeholder="Reply..."
                          className="flex-1 bg-transparent text-base placeholder:text-muted focus:outline-none select-text"
                        />
                        <button
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => void handleReply(activePost.id)}
                          aria-label="Send reply"
                          className="w-8 h-8 rounded-full bg-grid-blue text-white flex items-center justify-center active:scale-90 transition"
                        >
                          <Send className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </article>
                )
              )}
            </div>
            </div>
          </div>
        )}
      </div>

      {/* Floating Post Action Button just above the bottom 3-tab dock */}
      <AnimatePresence>
        {!composerOpen && !confirmDeletePostId && !inputFocused && (
          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.94 }}
            transition={{ type: "spring", stiffness: 400, damping: 26 }}
            className="fixed bottom-[82px] left-1/2 -translate-x-1/2 z-30 pointer-events-none"
          >
            <button
              type="button"
              onClick={() => setComposerOpen(true)}
              className="pointer-events-auto duo-btn-blue inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full text-sm shadow-[0_10px_28px_rgba(37,99,235,0.4)]"
            >
              <Plus className="w-4 h-4" strokeWidth={2.75} />
              Post
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Spring Post Composer Sheet */}
      <AnimatePresence>
        {composerOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={(e) => {
              if (e.target === e.currentTarget) setComposerOpen(false);
            }}
            className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-end justify-center"
          >
            <motion.form
              initial={{ y: "100%" }}
              animate={{ y: 0 }}
              exit={{ y: "100%" }}
              transition={{ type: "spring", stiffness: 400, damping: 25 }}
              onSubmit={handlePublish}
              className="w-full max-w-[430px] bg-surface rounded-t-3xl border-t border-border p-5 pb-safe space-y-4 select-text"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold tracking-tight">New post</h2>
                <button
                  type="button"
                  onClick={() => setComposerOpen(false)}
                  className="p-1.5 rounded-full hover:bg-surface-muted"
                  aria-label="Close"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <textarea
                rows={4}
                autoFocus
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                placeholder="What did you get done today?"
                className="w-full rounded-2xl border border-border bg-background p-4 text-base focus:outline-none focus:border-grid-blue resize-none"
              />

              {publishError && (
                <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl p-2.5">
                  {publishError}
                </p>
              )}

              <div className="flex items-center justify-between gap-3">
                <span className="text-xs text-muted font-mono">
                  Visible to {audienceLabel}
                </span>
                <button
                  type="submit"
                  disabled={publishing}
                  className="duo-btn-blue px-6 py-2.5 text-sm inline-flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  {publishing && <Loader2 className="w-4 h-4 animate-spin" />}
                  Post
                </button>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>
      <ConfirmSheet
        open={Boolean(confirmDeletePostId)}
        title="Delete this post?"
        description="This check-in and its comments will be permanently removed from your circle feed and timeline."
        confirmLabel="Delete post"
        busy={Boolean(
          confirmDeletePostId && deletingPostId === confirmDeletePostId
        )}
        onCancel={() => setConfirmDeletePostId(null)}
        onConfirm={() => {
          if (confirmDeletePostId) {
            return handleDeletePost(confirmDeletePostId);
          }
        }}
      />
    </div>
  );
}

export default function FeedPage() {
  return (
    <Suspense fallback={<FeedSkeleton />}>
      <FeedPageContent />
    </Suspense>
  );
}

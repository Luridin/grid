"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Bell,
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Lock,
  MessageCircle,
  Plus,
  RotateCcw,
  Send,
  Trash2,
  X,
} from "lucide-react";
import { AuthGate } from "@/components/AuthGate";

type FeedResponse = {
  id: string;
  authorId: string;
  authorName: string;
  body: string;
  createdAt: string;
};

type FeedPost = {
  id: string;
  authorId: string;
  authorName: string;
  authorHandle: string;
  isMine: boolean;
  kind: "photo" | "checkin";
  caption: string;
  audience: "all_friends" | "close_circle";
  hasMedia: boolean;
  createdAt: string;
  responses: FeedResponse[];
};

type FeedPayload = {
  authenticated: boolean;
  profile?: {
    display_name: string;
    handle: string;
    circle_id: string;
  };
  friendCount?: number;
  posts?: FeedPost[];
};

const SWIPE_DISTANCE_PX = 42;
const SWIPE_FLICK_MIN_PX = 20;
const SWIPE_FLICK_VELOCITY = 0.28; // px per ms
const INPUT_SELECTOR = "input, textarea, select";
const CLICKABLE_SELECTOR = "input, textarea, select, button, a, label";

function formatRelativeTime(iso: string) {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.max(0, Math.floor(diffMs / 60000));
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

export default function FeedPage() {
  const [loading, setLoading] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);
  const [circleId, setCircleId] = useState("circle_1");
  const [friendCount, setFriendCount] = useState(0);
  const [posts, setPosts] = useState<FeedPost[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);

  // Refs for zero-jank 60fps swipe animations across the entire screen
  const screenRef = useRef<HTMLDivElement | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const backCardRef = useRef<HTMLDivElement | null>(null);
  const animatingRef = useRef(false);

  // Latest navigation bounds stored in a ref so native touch listeners stay fresh
  const navRef = useRef({
    canGoPrev: false,
    canGoNext: false,
    postsLength: 0,
    composerOpen: false,
  });

  const [composerOpen, setComposerOpen] = useState(false);
  const [caption, setCaption] = useState("");
  const [postKind, setPostKind] = useState<"photo" | "checkin">("checkin");
  const [file, setFile] = useState<File | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [publishError, setPublishError] = useState<string | null>(null);
  const [deletingPostId, setDeletingPostId] = useState<string | null>(null);
  const [feedError, setFeedError] = useState<string | null>(null);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});

  const loadFeed = useCallback(async () => {
    try {
      const res = await fetch("/api/feed", { cache: "no-store" });
      const data = (await res.json()) as FeedPayload;
      if (!data.authenticated) {
        setAuthenticated(false);
        setLoading(false);
        return;
      }
      setAuthenticated(true);
      setCircleId(data.profile?.circle_id ?? "circle_1");
      setFriendCount(data.friendCount ?? 0);
      const nextPosts = data.posts ?? [];
      setPosts(nextPosts);
      setCurrentIndex((idx) => Math.min(idx, nextPosts.length));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadFeed();
  }, [loadFeed]);

  const canGoPrev = currentIndex > 0;
  const canGoNext = posts.length > 0 && currentIndex < posts.length;

  useEffect(() => {
    navRef.current = {
      canGoPrev,
      canGoNext,
      postsLength: posts.length,
      composerOpen,
    };
  }, [canGoPrev, canGoNext, posts.length, composerOpen]);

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
      back.style.opacity = `${0.55 + progress * 0.4}`;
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
    // Right swipe -> next (flies right); Left swipe -> previous (flies left)
    const exitX = direction === "next" ? 460 : -460;
    const exitRot = direction === "next" ? 10 : -10;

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

      // Gently settle incoming card into place on next frame
      requestAnimationFrame(() => {
        const nextCard = cardRef.current;
        const nextBack = backCardRef.current;
        if (nextCard) {
          const enterFromX = direction === "next" ? -18 : 18;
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
          nextBack.style.opacity = "0.55";
        }
        window.setTimeout(() => {
          animatingRef.current = false;
        }, 160);
      });
    }, 185);
  }, []);

  // Full-screen native touch + mouse swipe gesture handling (zero React re-renders during drag)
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
      if (animatingRef.current || navRef.current.composerOpen) return;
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
        const resisting = (dx > 0 && !allowNext) || (dx < 0 && !allowPrev);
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

      if (shouldCommit && dx > 0 && allowNext) {
        // Right swipe -> Next post
        commitTransition("next");
      } else if (shouldCommit && dx < 0 && allowPrev) {
        // Left swipe -> Previous post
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

  // Keyboard support for desktop testing (Right = next, Left = previous)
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
    if (!caption.trim() && !file) {
      setPublishError("Add a photo or a short note first.");
      return;
    }

    setPublishing(true);
    try {
      const formData = new FormData();
      formData.append("kind", postKind);
      formData.append("caption", caption.trim());
      formData.append("audience", "all_friends");
      if (file) {
        formData.append("file", file);
      }

      const res = await fetch("/api/posts", {
        method: "POST",
        body: formData,
      });

      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok) {
        setPublishError(data.error || "Could not publish post.");
        setPublishing(false);
        return;
      }

      setCaption("");
      setFile(null);
      setComposerOpen(false);
      setCurrentIndex(0);
      await loadFeed();
    } catch {
      setPublishError("Network error while publishing.");
    } finally {
      setPublishing(false);
    }
  }

  async function handleDeletePost(postId: string) {
    const confirmed = window.confirm(
      "Delete this post? It will be removed from the feed and its private media link will stop working."
    );
    if (!confirmed) return;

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
      } else {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setFeedError(data.error || "Could not delete post. Please try again.");
      }
    } catch {
      setFeedError("Network error while deleting post.");
    } finally {
      setDeletingPostId(null);
    }
  }

  async function handleReply(postId: string) {
    const text = (replyDrafts[postId] ?? "").trim();
    if (!text) return;

    setReplyDrafts((prev) => ({ ...prev, [postId]: "" }));
    const res = await fetch(`/api/posts/${postId}/responses`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ body: text }),
    });
    if (res.ok) {
      await loadFeed();
    }
  }

  if (loading) {
    return (
      <div className="flex-1 flex items-center justify-center py-20 text-xs text-muted gap-2">
        <Loader2 className="w-4 h-4 animate-spin text-accent" />
        Loading your circle...
      </div>
    );
  }

  if (!authenticated) {
    return <AuthGate />;
  }

  const audienceLabel =
    friendCount === 1 ? "Friends (1)" : `Friends (${friendCount})`;
  const isCaughtUpCard = posts.length > 0 && currentIndex >= posts.length;
  const activePost = !isCaughtUpCard ? posts[currentIndex] : null;
  const hasCardBehind = posts.length > 0 && currentIndex < posts.length;
  const remainingUpdates = Math.max(0, posts.length - currentIndex);

  return (
    <div
      ref={screenRef}
      className="flex flex-col min-h-[calc(100dvh-5.5rem)] overflow-x-hidden overscroll-x-none select-none"
    >
      <header className="sticky top-0 z-30 bg-background/90 backdrop-blur-md border-b border-border px-5 pt-safe pb-3 flex items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold tracking-tight">Grid</h1>
          <p className="text-xs text-muted">
            Newest first · {circleId.replace("_", " ")}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {/* Update Notification Counter */}
          <button
            type="button"
            onClick={() => void loadFeed()}
            title="Tap to refresh updates"
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-xs font-medium transition ${
              remainingUpdates > 0
                ? "bg-accent-soft border-accent/30 text-accent"
                : "bg-surface-muted border-border text-muted"
            }`}
          >
            <Bell className="w-3.5 h-3.5" />
            <span className="font-mono">{remainingUpdates}</span>
            <span className="text-[11px]">
              {remainingUpdates === 1 ? "update" : "updates"}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setComposerOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-full bg-foreground text-background text-xs font-medium px-3.5 py-2 active:scale-95 transition"
          >
            <Plus className="w-3.5 h-3.5" />
            Post
          </button>
        </div>
      </header>

      <div className="flex-1 flex flex-col px-4 pt-4 pb-4 gap-3">
        {feedError && (
          <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl p-3">
            {feedError}
          </p>
        )}

        {posts.length === 0 ? (
          <div className="my-auto bg-surface border border-border rounded-3xl p-7 text-center space-y-2.5 shadow-sm">
            <p className="text-base font-semibold">
              Your private feed is quiet
            </p>
            <p className="text-xs text-muted leading-relaxed">
              Post your first photo or workout check-in, or invite close friends
              from the Circle tab.
            </p>
          </div>
        ) : (
          <>
            {/* Swipeable Card Stage (swiping works anywhere on the screen) */}
            <div className="relative flex-1 flex flex-col justify-center">
              {hasCardBehind && (
                <div
                  ref={backCardRef}
                  aria-hidden="true"
                  style={{
                    transform: "scale(0.95) translate3d(0, 8px, 0)",
                    opacity: 0.55,
                  }}
                  className="absolute inset-x-3 top-3 bottom-1 rounded-3xl bg-surface/80 border border-border pointer-events-none will-change-transform"
                />
              )}

              <div
                ref={cardRef}
                className="relative z-10 w-full cursor-grab active:cursor-grabbing will-change-transform"
              >
                {isCaughtUpCard ? (
                  <div className="bg-surface border border-border rounded-3xl min-h-[430px] p-7 flex flex-col items-center justify-center text-center space-y-4 shadow-[0_8px_30px_rgba(20,20,19,0.06)]">
                    <div className="w-12 h-12 rounded-2xl bg-accent-soft text-accent flex items-center justify-center">
                      <CheckCircle2 className="w-6 h-6" />
                    </div>
                    <div className="space-y-1.5 max-w-[260px]">
                      <h2 className="text-base font-semibold text-foreground">
                        You&apos;re all caught up
                      </h2>
                      <p className="text-xs text-muted leading-relaxed">
                        You&apos;ve seen all {posts.length}{" "}
                        {posts.length === 1 ? "post" : "posts"} from your
                        circle. No algorithmic suggestions or infinite scroll.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setCurrentIndex(0)}
                      className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-4 py-2 text-xs font-medium text-foreground hover:bg-surface-muted transition"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Back to newest
                    </button>
                  </div>
                ) : (
                  activePost && (
                    <article
                      key={activePost.id}
                      className="bg-surface border border-border rounded-3xl overflow-hidden flex flex-col min-h-[430px] max-h-[calc(100dvh-215px)] shadow-[0_8px_30px_rgba(20,20,19,0.06)]"
                    >
                      {/* Card Header */}
                      <div className="px-4 pt-4 pb-3 flex items-center justify-between border-b border-border/60 shrink-0">
                        <div className="flex items-center gap-2.5">
                          <div className="w-9 h-9 rounded-full bg-surface-muted border border-border flex items-center justify-center text-xs font-semibold">
                            {activePost.authorName[0]?.toUpperCase() || "?"}
                          </div>
                          <div>
                            <p className="text-sm font-medium leading-tight">
                              {activePost.authorName}
                            </p>
                            <p className="text-[11px] text-muted">
                              @{activePost.authorHandle} ·{" "}
                              {formatRelativeTime(activePost.createdAt)}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="inline-flex items-center gap-1 text-[11px] text-muted bg-surface-muted px-2 py-0.5 rounded-full">
                            <Lock className="w-3 h-3" />
                            Friends
                          </span>
                          {activePost.isMine && (
                            <button
                              type="button"
                              disabled={deletingPostId === activePost.id}
                              onClick={() => void handleDeletePost(activePost.id)}
                              aria-label="Delete post"
                              title="Delete post and revoke media access"
                              className="p-1.5 text-muted hover:text-red-600 disabled:opacity-40 rounded-lg transition"
                            >
                              {deletingPostId === activePost.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Trash2 className="w-3.5 h-3.5" />
                              )}
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Scrollable Post Content + Comments inside the Card */}
                      <div className="flex-1 overflow-y-auto px-4 py-3.5 space-y-3">
                        {activePost.kind === "checkin" && (
                          <div>
                            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-accent bg-accent-soft px-2.5 py-1 rounded-full">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Habit check-in
                            </span>
                          </div>
                        )}

                        {activePost.hasMedia && (
                          <div className="overflow-hidden rounded-2xl border border-border bg-surface-muted">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={`/api/media/${activePost.id}`}
                              alt={
                                activePost.caption ||
                                `Shared by ${activePost.authorName}`
                              }
                              draggable={false}
                              className="w-full max-h-[280px] object-cover"
                            />
                          </div>
                        )}

                        {activePost.caption && (
                          <p className="text-sm leading-relaxed text-foreground whitespace-pre-wrap">
                            {activePost.caption}
                          </p>
                        )}

                        {/* Comments on this Post */}
                        <div className="pt-2 border-t border-border/70 space-y-2">
                          <p className="text-[11px] font-medium text-muted uppercase tracking-wider">
                            Comments ({activePost.responses.length})
                          </p>
                          {activePost.responses.length === 0 ? (
                            <p className="text-xs text-muted">
                              No comments yet. Leave a note below.
                            </p>
                          ) : (
                            activePost.responses.map((reply) => (
                              <div
                                key={reply.id}
                                className="text-xs leading-relaxed bg-surface-muted/60 rounded-xl px-3 py-2"
                              >
                                <span className="font-semibold text-foreground mr-1.5">
                                  {reply.authorName}
                                </span>
                                <span className="text-foreground/90">
                                  {reply.body}
                                </span>
                                <span className="text-muted ml-1.5">
                                  {formatRelativeTime(reply.createdAt)}
                                </span>
                              </div>
                            ))
                          )}
                        </div>
                      </div>

                      {/* Pinned Comment Composer inside the Card */}
                      <div className="border-t border-border bg-surface-muted/40 px-4 py-3 shrink-0">
                        <div className="flex items-center gap-2">
                          <MessageCircle className="w-4 h-4 text-muted shrink-0" />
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
                            placeholder="Send a quick note to support..."
                            className="flex-1 bg-transparent text-xs placeholder:text-muted focus:outline-none select-text"
                          />
                          <button
                            type="button"
                            onClick={() => void handleReply(activePost.id)}
                            aria-label="Send response"
                            className="text-accent p-1.5 rounded-lg hover:bg-accent-soft transition"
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

            {/* Bottom Swipe Controls & Hint */}
            <div className="flex items-center justify-between pt-1 px-1">
              <button
                type="button"
                disabled={!canGoPrev}
                onClick={() => commitTransition("prev")}
                className="inline-flex items-center gap-1 rounded-full border border-border bg-surface px-3 py-1.5 text-xs font-medium text-foreground disabled:opacity-35 active:scale-95 transition"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                Prev
              </button>

              <p className="text-[11px] text-muted text-center">
                Swipe right for next · left for prev
              </p>

              <button
                type="button"
                disabled={!canGoNext}
                onClick={() => commitTransition("next")}
                className="inline-flex items-center gap-1 rounded-full border border-border bg-surface px-3 py-1.5 text-xs font-medium text-foreground disabled:opacity-35 active:scale-95 transition"
              >
                Next
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </>
        )}
      </div>

      {composerOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-end justify-center">
          <form
            onSubmit={handlePublish}
            className="w-full max-w-[430px] bg-surface rounded-t-3xl border-t border-border p-5 pb-safe space-y-4 select-text"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold">Post to your circle</h2>
              <button
                type="button"
                onClick={() => setComposerOpen(false)}
                className="p-1.5 rounded-full hover:bg-surface-muted"
                aria-label="Close composer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setPostKind("checkin")}
                className={`flex-1 py-2 text-xs font-medium rounded-xl border transition ${
                  postKind === "checkin"
                    ? "bg-accent-soft border-accent text-accent"
                    : "border-border text-muted"
                }`}
              >
                Habit check-in
              </button>
              <button
                type="button"
                onClick={() => setPostKind("photo")}
                className={`flex-1 py-2 text-xs font-medium rounded-xl border inline-flex items-center justify-center gap-1.5 transition ${
                  postKind === "photo"
                    ? "bg-accent-soft border-accent text-accent"
                    : "border-border text-muted"
                }`}
              >
                <Camera className="w-3.5 h-3.5" />
                Photo moment
              </button>
            </div>

            {postKind === "photo" && (
              <label className="block border border-dashed border-border rounded-xl p-4 text-center text-xs text-muted cursor-pointer hover:bg-surface-muted/50">
                {file
                  ? `Selected: ${file.name} (${Math.round(file.size / 1024)} KB)`
                  : "Tap to choose or capture a private photo (max 8 MB)"}
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                  className="sr-only"
                />
              </label>
            )}

            <textarea
              rows={3}
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="How did today's session or moment go?"
              className="w-full rounded-xl border border-border bg-background p-3 text-sm focus:outline-none focus:border-foreground resize-none"
            />

            <div className="flex items-center justify-between bg-surface-muted rounded-xl px-3 py-2 text-xs">
              <span className="text-muted inline-flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5" />
                Visible to
              </span>
              <span className="font-medium text-foreground">
                {audienceLabel}
              </span>
            </div>

            {publishError && (
              <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl p-2.5">
                {publishError}
              </p>
            )}

            <button
              type="submit"
              disabled={publishing}
              className="w-full py-3 rounded-xl bg-foreground text-background text-sm font-medium inline-flex items-center justify-center gap-2 disabled:opacity-50 active:scale-[0.99] transition"
            >
              {publishing && <Loader2 className="w-4 h-4 animate-spin" />}
              Post
            </button>
          </form>
        </div>
      )}
    </div>
  );
}

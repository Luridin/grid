"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Loader2, Lock, MessageCircle, Trash2 } from "lucide-react";
import { AuthGate } from "@/components/AuthGate";
import { useLiveStreaks } from "@/components/LiveStreakProvider";
import { UserIdentity } from "@/components/UserIdentity";
import { getCached, setCached } from "@/lib/client-cache";
import type { LiveStreakBadgeData } from "@/lib/live-streaks";

type TimelineResponse = {
  id: string;
  authorId: string;
  authorName: string;
  authorStreak?: LiveStreakBadgeData;
  body: string;
  createdAt: string;
};

type TimelinePost = {
  id: string;
  kind: "photo" | "checkin";
  caption: string;
  audience: "all_friends" | "close_circle";
  createdAt: string;
  responses: TimelineResponse[];
};

type TimelinePayload = {
  authenticated: boolean;
  userId?: string;
  profile?: {
    display_name: string;
    handle: string;
  } | null;
  liveStreaks?: Record<string, LiveStreakBadgeData>;
  posts?: TimelinePost[];
};

function formatPostDate(iso: string) {
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso));
}

export default function TimelinePage() {
  const { hydrateStreaks } = useLiveStreaks();
  const cached = getCached<TimelinePayload>("timeline");
  const [loading, setLoading] = useState(!cached);
  const [authenticated, setAuthenticated] = useState(
    Boolean(cached?.authenticated)
  );
  const [userId, setUserId] = useState<string | null>(cached?.userId ?? null);
  const [displayName, setDisplayName] = useState(
    cached?.profile?.display_name ?? ""
  );
  const [handle, setHandle] = useState(cached?.profile?.handle ?? "");
  const [posts, setPosts] = useState<TimelinePost[]>(cached?.posts ?? []);
  const [deletingPostId, setDeletingPostId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadTimeline = useCallback(async () => {
    try {
      const res = await fetch("/api/timeline", { cache: "no-store" });
      const data = (await res.json()) as TimelinePayload;
      if (!data.authenticated) {
        setAuthenticated(false);
        setLoading(false);
        return;
      }
      setCached("timeline", data);
      setAuthenticated(true);
      setUserId(data.userId ?? null);
      setDisplayName(data.profile?.display_name ?? "");
      setHandle(data.profile?.handle ?? "");
      if (data.liveStreaks) {
        hydrateStreaks(data.liveStreaks);
      }
      setPosts(data.posts ?? []);
    } finally {
      setLoading(false);
    }
  }, [hydrateStreaks]);

  useEffect(() => {
    void loadTimeline();
  }, [loadTimeline]);

  async function handleDelete(postId: string) {
    const confirmed = window.confirm(
      "Delete this post? It will be removed from your timeline and circle feed."
    );
    if (!confirmed) return;

    setError(null);
    setDeletingPostId(postId);
    try {
      const res = await fetch(`/api/posts/${postId}`, { method: "DELETE" });
      if (res.ok) {
        setPosts((prev) => prev.filter((p) => p.id !== postId));
      } else {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setError(data.error || "Could not delete post.");
      }
    } catch {
      setError("Network error while deleting post.");
    } finally {
      setDeletingPostId(null);
    }
  }

  if (loading) {
    return (
      <div className="flex-1 flex items-center justify-center py-20 text-xs text-muted gap-2">
        <Loader2 className="w-4 h-4 animate-spin text-accent" />
        Loading your timeline...
      </div>
    );
  }

  if (!authenticated) {
    return <AuthGate />;
  }

  return (
    <div className="flex flex-col">
      <header className="sticky top-0 z-30 bg-background/90 backdrop-blur-md border-b border-border px-5 pt-safe pb-3 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <UserIdentity
            userId={userId}
            name={displayName || "Timeline"}
            size="md"
          />
          <p className="text-xs text-muted">
            {handle ? `@${handle} · ` : ""}Your posts, newest first
          </p>
        </div>
        <span className="font-mono text-xs bg-surface-muted px-2.5 py-1 rounded-full text-muted">
          {posts.length} {posts.length === 1 ? "post" : "posts"}
        </span>
      </header>

      <div className="px-4 py-4 space-y-4">
        {error && (
          <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl p-3">
            {error}
          </p>
        )}

        {posts.length === 0 ? (
          <div className="bg-surface border border-border rounded-2xl p-6 text-center space-y-2">
            <p className="text-sm font-medium">No posts yet</p>
            <p className="text-xs text-muted leading-relaxed">
              Posts and habit check-ins you publish will appear here in
              chronological order, newest first.
            </p>
          </div>
        ) : (
          <div className="relative pl-5 space-y-4 before:content-[''] before:absolute before:left-[7px] before:top-2 before:bottom-2 before:w-px before:bg-border">
            {posts.map((post) => (
              <article
                key={post.id}
                className="relative bg-surface border border-border rounded-2xl p-4 space-y-2.5"
              >
                <span
                  aria-hidden="true"
                  className="absolute -left-[18px] top-5 w-2.5 h-2.5 rounded-full bg-accent border-2 border-background"
                />

                <div className="flex items-center justify-between gap-2">
                  <time className="font-mono text-[11px] text-muted">
                    {formatPostDate(post.createdAt)}
                  </time>
                  <div className="flex items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 text-[11px] text-muted bg-surface-muted px-2 py-0.5 rounded-full">
                      <Lock className="w-3 h-3" />
                      Friends
                    </span>
                    <button
                      type="button"
                      disabled={deletingPostId === post.id}
                      onClick={() => void handleDelete(post.id)}
                      aria-label="Delete post"
                      className="p-1 text-muted hover:text-red-600 disabled:opacity-40 rounded-lg transition"
                    >
                      {deletingPostId === post.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </div>

                {post.kind === "checkin" && (
                  <div>
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-accent bg-accent-soft px-2 py-0.5 rounded-full">
                      <CheckCircle2 className="w-3 h-3" />
                      Habit check-in
                    </span>
                  </div>
                )}

                {post.caption && (
                  <p className="text-sm leading-relaxed text-foreground whitespace-pre-wrap">
                    {post.caption}
                  </p>
                )}

                {post.responses.length > 0 && (
                  <div className="pt-2 border-t border-border/70 space-y-1.5">
                    <p className="text-[11px] text-muted inline-flex items-center gap-1">
                      <MessageCircle className="w-3 h-3" />
                      {post.responses.length}{" "}
                      {post.responses.length === 1 ? "comment" : "comments"}
                    </p>
                    {post.responses.map((r) => (
                      <div
                        key={r.id}
                        className="text-xs bg-surface-muted/60 rounded-xl px-3 py-1.5"
                      >
                        <UserIdentity
                          userId={r.authorId}
                          name={r.authorName}
                          initialStreak={r.authorStreak}
                          size="xs"
                          inline
                          className="mr-1.5"
                        />
                        <span className="text-foreground/90">{r.body}</span>
                      </div>
                    ))}
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

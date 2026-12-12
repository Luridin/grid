"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Loader2, Trash2 } from "lucide-react";
import { AuthGate } from "@/components/AuthGate";
import { useLiveStreaks } from "@/components/LiveStreakProvider";
import { UserIdentity } from "@/components/UserIdentity";
import { MemberAvatar } from "@/components/MemberAvatar";
import {
  getCached,
  readPersistedCache,
  setCached,
} from "@/lib/client-cache";
import { triggerFirstTimeTourIfNeeded } from "@/lib/guided-tour";
import type { LiveStreakBadgeData } from "@/lib/live-streaks";

type TimelineResponse = {
  id: string;
  authorId: string;
  authorName: string;
  authorAvatarUrl?: string | null;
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
  avatarUrl?: string | null;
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
  const [avatarUrl, setAvatarUrl] = useState<string | null>(
    cached?.avatarUrl ?? null
  );
  const [displayName, setDisplayName] = useState(
    cached?.profile?.display_name ?? ""
  );
  const [handle, setHandle] = useState(cached?.profile?.handle ?? "");
  const [posts, setPosts] = useState<TimelinePost[]>(cached?.posts ?? []);
  const [deletingPostId, setDeletingPostId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadTimeline = useCallback(async () => {
    try {
      const req = fetch("/api/timeline", { cache: "no-store" });
      await Promise.resolve();
      const persisted = readPersistedCache<TimelinePayload>("timeline");
      if (persisted?.authenticated) {
        setAuthenticated(true);
        setUserId(persisted.userId ?? null);
        setAvatarUrl(persisted.avatarUrl ?? null);
        setDisplayName(persisted.profile?.display_name ?? "");
        setHandle(persisted.profile?.handle ?? "");
        if (persisted.liveStreaks) {
          hydrateStreaks(persisted.liveStreaks);
        }
        setPosts(persisted.posts ?? []);
        setLoading(false);
      }

      const res = await req;
      const data = (await res.json()) as TimelinePayload;
      if (!data.authenticated) {
        setAuthenticated(false);
        setLoading(false);
        return;
      }
      setCached("timeline", data);
      setAuthenticated(true);
      triggerFirstTimeTourIfNeeded();
      setUserId(data.userId ?? null);
      setAvatarUrl(data.avatarUrl ?? null);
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
    const confirmed = window.confirm("Delete this post?");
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
        <Loader2 className="w-4 h-4 animate-spin text-grid-blue" />
        Loading...
      </div>
    );
  }

  if (!authenticated) {
    return <AuthGate />;
  }

  return (
    <div className="flex flex-col">
      <header className="sticky top-0 z-30 bg-background/85 backdrop-blur-xl border-b border-border/70 px-5 pt-safe pb-3 flex items-center justify-between gap-2">
        <Link
          href={
            handle || userId
              ? `/u/${encodeURIComponent(handle || userId || "")}`
              : "/account"
          }
          className="flex items-center gap-2.5 min-w-0 group"
        >
          <MemberAvatar
            seed={userId}
            name={displayName || "Timeline"}
            avatarUrl={avatarUrl}
            size="sm"
            className="group-hover:ring-grid-blue transition"
          />
          <UserIdentity
            userId={userId}
            name={displayName || "Timeline"}
            size="md"
          />
        </Link>
        <span className="font-mono text-xs text-muted shrink-0">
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
          <div className="club-panel p-8 text-center space-y-1.5">
            <p className="text-sm font-semibold">No entries yet</p>
            <p className="text-xs text-muted">
              Your posts and shared check-ins will log here.
            </p>
          </div>
        ) : (
          <div className="relative pl-5 space-y-3.5 before:content-[''] before:absolute before:left-[6px] before:top-3 before:bottom-3 before:w-px before:bg-border">
            {posts.map((post) => (
              <article
                key={post.id}
                className="relative club-panel p-4 space-y-2.5"
              >
                <span
                  aria-hidden="true"
                  className="absolute -left-[18px] top-5 w-2.5 h-2.5 rounded-full bg-grid-blue ring-4 ring-background"
                />

                <div className="flex items-center justify-between gap-2">
                  <time className="font-mono text-[11px] text-muted">
                    {formatPostDate(post.createdAt)}
                  </time>
                  <button
                    type="button"
                    disabled={deletingPostId === post.id}
                    onClick={() => void handleDelete(post.id)}
                    aria-label="Delete post"
                    className="p-1 text-muted hover:text-red-500 disabled:opacity-40 rounded-lg transition"
                  >
                    {deletingPostId === post.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>

                {post.caption && (
                  <p className="text-[15px] font-medium leading-relaxed text-foreground whitespace-pre-wrap">
                    {post.caption}
                  </p>
                )}

                {post.responses.length > 0 && (
                  <div className="pt-2.5 border-t border-border space-y-2">
                    {post.responses.map((r) => (
                      <div
                        key={r.id}
                        className="text-xs leading-relaxed flex items-start gap-2"
                      >
                        <Link
                          href={`/u/${encodeURIComponent(r.authorId)}`}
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
                            href={`/u/${encodeURIComponent(r.authorId)}`}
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
                          <span className="text-foreground/85">{r.body}</span>
                        </div>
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

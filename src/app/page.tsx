"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Camera,
  CheckCircle2,
  Loader2,
  Lock,
  MessageCircle,
  Plus,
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
      setPosts(data.posts ?? []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadFeed();
  }, [loadFeed]);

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
        setPosts((prev) => prev.filter((p) => p.id !== postId));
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

  return (
    <div className="flex flex-col">
      <header className="sticky top-0 z-30 bg-background/90 backdrop-blur-md border-b border-border px-5 pt-safe pb-3 flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold tracking-tight">Grid</h1>
          <p className="text-xs text-muted">
            Newest first · {circleId.replace("_", " ")}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setComposerOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-full bg-foreground text-background text-xs font-medium px-3.5 py-2 active:scale-95 transition"
        >
          <Plus className="w-3.5 h-3.5" />
          Share
        </button>
      </header>

      <div className="px-4 py-4 space-y-4">
        {feedError && (
          <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl p-3">
            {feedError}
          </p>
        )}
        {posts.length === 0 ? (
          <div className="bg-surface border border-border rounded-2xl p-6 text-center space-y-2">
            <p className="text-sm font-medium">Your private feed is quiet</p>
            <p className="text-xs text-muted leading-relaxed">
              Share your first photo or workout check-in, or invite close
              friends from the Circle tab.
            </p>
          </div>
        ) : (
          posts.map((post) => (
            <article
              key={post.id}
              className="bg-surface border border-border rounded-2xl overflow-hidden"
            >
              <div className="px-4 pt-3.5 pb-2.5 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-full bg-surface-muted border border-border flex items-center justify-center text-xs font-semibold">
                    {post.authorName[0]?.toUpperCase() || "?"}
                  </div>
                  <div>
                    <p className="text-sm font-medium leading-tight">
                      {post.authorName}
                    </p>
                    <p className="text-[11px] text-muted">
                      @{post.authorHandle} · {formatRelativeTime(post.createdAt)}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="inline-flex items-center gap-1 text-[11px] text-muted bg-surface-muted px-2 py-0.5 rounded-full">
                    <Lock className="w-3 h-3" />
                    Friends
                  </span>
                  {post.isMine && (
                    <button
                      type="button"
                      disabled={deletingPostId === post.id}
                      onClick={() => void handleDeletePost(post.id)}
                      aria-label="Delete post"
                      title="Delete post and revoke media access"
                      className="p-1 text-muted hover:text-red-600 disabled:opacity-40 rounded-lg transition"
                    >
                      {deletingPostId === post.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="w-3.5 h-3.5" />
                      )}
                    </button>
                  )}
                </div>
              </div>

              {post.kind === "checkin" && (
                <div className="px-4 pb-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-accent bg-accent-soft px-2.5 py-1 rounded-full">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Habit check-in
                  </span>
                </div>
              )}

              {post.hasMedia && (
                <div className="mx-4 mb-3 overflow-hidden rounded-xl border border-border bg-surface-muted">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={`/api/media/${post.id}`}
                    alt={post.caption || `Shared by ${post.authorName}`}
                    className="w-full max-h-[380px] object-cover"
                    loading="lazy"
                  />
                </div>
              )}

              {post.caption && (
                <p className="px-4 pb-3 text-sm leading-relaxed text-foreground whitespace-pre-wrap">
                  {post.caption}
                </p>
              )}

              <div className="border-t border-border bg-surface-muted/40 px-4 py-3 space-y-2.5">
                {post.responses.map((reply) => (
                  <div key={reply.id} className="text-xs leading-relaxed">
                    <span className="font-semibold text-foreground mr-1.5">
                      {reply.authorName}
                    </span>
                    <span className="text-foreground/90">{reply.body}</span>
                    <span className="text-muted ml-1.5">
                      {formatRelativeTime(reply.createdAt)}
                    </span>
                  </div>
                ))}

                <div className="flex items-center gap-2 pt-0.5">
                  <MessageCircle className="w-4 h-4 text-muted shrink-0" />
                  <input
                    type="text"
                    value={replyDrafts[post.id] ?? ""}
                    onChange={(e) =>
                      setReplyDrafts((prev) => ({
                        ...prev,
                        [post.id]: e.target.value,
                      }))
                    }
                    onKeyDown={(e) => {
                      if (e.key === "Enter") void handleReply(post.id);
                    }}
                    placeholder="Send a quick note to support..."
                    className="flex-1 bg-transparent text-xs placeholder:text-muted focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => void handleReply(post.id)}
                    aria-label="Send response"
                    className="text-accent p-1 rounded-lg hover:bg-accent-soft transition"
                  >
                    <Send className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </article>
          ))
        )}

        {/* Explicit calm stopping point required by the Grid spec */}
        <div className="py-8 text-center space-y-1">
          <p className="text-xs font-medium text-foreground">
            You&apos;re all caught up
          </p>
          <p className="text-xs text-muted">
            No algorithmic suggestions or infinite scroll.
          </p>
        </div>
      </div>

      {composerOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-end justify-center">
          <form
            onSubmit={handlePublish}
            className="w-full max-w-[430px] bg-surface rounded-t-3xl border-t border-border p-5 pb-safe space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold">Share with your circle</h2>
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
              Publish
            </button>
          </form>
        </div>
      )}
    </div>
  );
}

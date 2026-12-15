"use client";

import { getCached, setCached } from "@/lib/client-cache";

const SEEN_STORAGE_PREFIX = "grid_seen_posts_v1:";
const MAX_LOCAL_IDS = 250;

type StoredSeenState = {
  ids: string[];
  seenBeforeMs: number;
};

type CachedFeedLike = {
  authenticated?: boolean;
  seenRecentCount?: number;
  showingSeen?: boolean;
  posts?: { id: string; createdAt: string }[];
  [key: string]: unknown;
};

function storageKey(userId?: string | null): string {
  return `${SEEN_STORAGE_PREFIX}${userId || "member"}`;
}

function readStoredSeen(userId?: string | null): StoredSeenState {
  if (typeof window === "undefined") {
    return { ids: [], seenBeforeMs: 0 };
  }
  try {
    const raw = window.localStorage.getItem(storageKey(userId));
    if (!raw) return { ids: [], seenBeforeMs: 0 };
    const parsed = JSON.parse(raw) as Partial<StoredSeenState>;
    return {
      ids: Array.isArray(parsed.ids)
        ? parsed.ids.filter((x): x is string => typeof x === "string")
        : [],
      seenBeforeMs:
        typeof parsed.seenBeforeMs === "number" &&
        Number.isFinite(parsed.seenBeforeMs)
          ? parsed.seenBeforeMs
          : 0,
    };
  } catch {
    return { ids: [], seenBeforeMs: 0 };
  }
}

function writeStoredSeen(
  userId: string | null | undefined,
  state: StoredSeenState
) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      storageKey(userId),
      JSON.stringify({
        ids: state.ids.slice(-MAX_LOCAL_IDS),
        seenBeforeMs: state.seenBeforeMs,
      })
    );
  } catch {
    // Ignore quota / private browsing errors
  }
}

export function filterPostsByLocalSeen<
  T extends { id: string; createdAt: string },
>(
  userId: string | null | undefined,
  posts: T[],
  pinPostId?: string | null
): { posts: T[]; filteredOutCount: number } {
  if (posts.length === 0) return { posts, filteredOutCount: 0 };
  const stored = readStoredSeen(userId);
  if (stored.ids.length === 0 && stored.seenBeforeMs <= 0) {
    return { posts, filteredOutCount: 0 };
  }

  const seenSet = new Set(stored.ids);
  const kept: T[] = [];
  let filteredOutCount = 0;

  for (const post of posts) {
    if (pinPostId && post.id === pinPostId) {
      kept.push(post);
      continue;
    }
    const postMs = Date.parse(post.createdAt);
    const isSeen =
      seenSet.has(post.id) ||
      (stored.seenBeforeMs > 0 &&
        Number.isFinite(postMs) &&
        postMs <= stored.seenBeforeMs);
    if (isSeen) {
      filteredOutCount += 1;
    } else {
      kept.push(post);
    }
  }

  return { posts: kept, filteredOutCount };
}

let pendingPostIds = new Set<string>();
let pendingSeenBefore: string | null = null;
let flushTimer: number | null = null;

function flushSeenToServer() {
  if (flushTimer !== null && typeof window !== "undefined") {
    window.clearTimeout(flushTimer);
    flushTimer = null;
  }

  const postIds = Array.from(pendingPostIds);
  const seenBefore = pendingSeenBefore;
  pendingPostIds = new Set();
  pendingSeenBefore = null;

  if (postIds.length === 0 && !seenBefore) return;

  void fetch("/api/feed/seen", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ postIds, seenBefore }),
    keepalive: true,
  }).catch(() => {
    // Local storage already persisted; next catch-up watermark will reconcile
  });
}

export function recordPostsSeen(
  userId: string | null | undefined,
  postIds: string[],
  options?: { seenBefore?: string | null; immediate?: boolean }
) {
  const cleanIds = postIds.filter(Boolean);
  const seenBeforeIso = options?.seenBefore ?? null;
  const reqBeforeMs = seenBeforeIso ? Date.parse(seenBeforeIso) : 0;
  const validBeforeMs =
    Number.isFinite(reqBeforeMs) && reqBeforeMs > 0 ? reqBeforeMs : 0;

  if (cleanIds.length === 0 && validBeforeMs <= 0) return;

  // 1. Persist immediately in localStorage
  const stored = readStoredSeen(userId);
  const mergedIds = Array.from(new Set([...stored.ids, ...cleanIds]));
  const nextBeforeMs = Math.max(stored.seenBeforeMs, validBeforeMs);
  writeStoredSeen(userId, { ids: mergedIds, seenBeforeMs: nextBeforeMs });

  // 2. Keep client feed cache pruned so tab switches & reloads never flash seen posts
  const cached = getCached<CachedFeedLike>("feed");
  if (cached && Array.isArray(cached.posts) && !cached.showingSeen) {
    const idSet = new Set(cleanIds);
    const remaining = cached.posts.filter((p) => {
      if (idSet.has(p.id)) return false;
      const ms = Date.parse(p.createdAt);
      if (nextBeforeMs > 0 && Number.isFinite(ms) && ms <= nextBeforeMs) {
        return false;
      }
      return true;
    });
    const newlyRemoved = cached.posts.length - remaining.length;
    if (newlyRemoved > 0) {
      setCached("feed", {
        ...cached,
        posts: remaining,
        seenRecentCount: (cached.seenRecentCount ?? 0) + newlyRemoved,
      });
    }
  }

  // 3. Batch & sync to Supabase
  for (const id of cleanIds) {
    pendingPostIds.add(id);
  }
  if (validBeforeMs > 0) {
    const currentPendingMs = pendingSeenBefore
      ? Date.parse(pendingSeenBefore)
      : 0;
    if (
      !Number.isFinite(currentPendingMs) ||
      validBeforeMs > currentPendingMs
    ) {
      pendingSeenBefore = new Date(validBeforeMs).toISOString();
    }
  }

  if (options?.immediate || typeof window === "undefined") {
    flushSeenToServer();
    return;
  }

  if (flushTimer === null) {
    flushTimer = window.setTimeout(flushSeenToServer, 280);
  }
}

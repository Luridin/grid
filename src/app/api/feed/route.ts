import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { fetchLiveStreaksMap } from "@/lib/live-streaks";
import { fetchAvatarsMap } from "@/lib/avatars";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const includeSeen = url.searchParams.get("includeSeen") === "1";
  const pinPostId = url.searchParams.get("post")?.trim() || null;

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ authenticated: false }, { status: 200 });
  }

  const [{ data: profile }, { count: friendCount }, { data: rawPosts, error }] =
    await Promise.all([
      supabase
        .from("profiles")
        .select("id, display_name, handle, circle_id, subscription_status")
        .eq("id", user.id)
        .maybeSingle(),
      supabase
        .from("connections")
        .select("id", { count: "exact", head: true })
        .eq("status", "accepted")
        .or(`user_a.eq.${user.id},user_b.eq.${user.id}`),
      supabase
        .from("posts")
        .select(
          `
          id,
          author_id,
          kind,
          caption,
          audience,
          media_path,
          created_at,
          author:profiles!posts_author_id_fkey (
            id,
            display_name,
            handle
          ),
          post_responses (
            id,
            author_id,
            body,
            created_at,
            author:profiles!post_responses_author_id_fkey (
              id,
              display_name,
              handle
            )
          )
        `
        )
        .is("deleted_at", null)
        .order("created_at", { ascending: false })
        .limit(50),
    ]);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const postIds = (rawPosts ?? []).map((p) => p.id);
  const streakUserIds: string[] = [user.id];
  for (const post of rawPosts ?? []) {
    streakUserIds.push(post.author_id);
    for (const r of post.post_responses ?? []) {
      streakUserIds.push(r.author_id);
    }
  }

  // Fetch live streaks, avatars, reactions, and seen views in parallel
  // (graceful fallback if migrations 005/006/008 aren't applied yet)
  const [streakMap, avatarMap, reactionsResult, viewsResult] =
    await Promise.all([
      fetchLiveStreaksMap(supabase, streakUserIds),
      fetchAvatarsMap(supabase, streakUserIds),
      postIds.length > 0
        ? supabase
            .from("post_reactions")
            .select("post_id, user_id, emoji")
            .in("post_id", postIds)
        : Promise.resolve({ data: [], error: null }),
      postIds.length > 0
        ? supabase
            .from("post_views")
            .select("post_id")
            .eq("user_id", user.id)
            .in("post_id", postIds)
        : Promise.resolve({ data: [], error: null }),
    ]);

  const viewedPostIds = new Set<string>();
  for (const row of viewsResult.data ?? []) {
    if (typeof row.post_id === "string") {
      viewedPostIds.add(row.post_id);
    }
  }

  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const seenBeforeRaw =
    typeof meta.feed_seen_before === "string" ? meta.feed_seen_before : null;
  const seenBeforeMs = seenBeforeRaw ? Date.parse(seenBeforeRaw) : 0;
  const validSeenBeforeMs =
    Number.isFinite(seenBeforeMs) && seenBeforeMs > 0 ? seenBeforeMs : 0;

  const seenPrefixes = new Set<string>(
    Array.isArray(meta.feed_seen_p)
      ? meta.feed_seen_p
          .filter((p): p is string => typeof p === "string" && p.length === 8)
          .map((p) => p.toLowerCase())
      : []
  );

  function isPostSeen(postId: string, createdAt: string): boolean {
    if (viewedPostIds.has(postId)) return true;
    if (seenPrefixes.has(postId.slice(0, 8).toLowerCase())) return true;
    if (validSeenBeforeMs > 0) {
      const postMs = Date.parse(createdAt);
      if (Number.isFinite(postMs) && postMs <= validSeenBeforeMs) {
        return true;
      }
    }
    return false;
  }

  const reactionsByPost = new Map<
    string,
    Map<string, { count: number; reactedByMe: boolean }>
  >();
  for (const r of reactionsResult.data ?? []) {
    const postMap = reactionsByPost.get(r.post_id) ?? new Map();
    const curr = postMap.get(r.emoji) ?? { count: 0, reactedByMe: false };
    curr.count += 1;
    if (r.user_id === user.id) curr.reactedByMe = true;
    postMap.set(r.emoji, curr);
    reactionsByPost.set(r.post_id, postMap);
  }

  const liveStreaks = Object.fromEntries(streakMap.entries());

  const allPosts = (rawPosts ?? []).map((post) => {
    const authorRecord = Array.isArray(post.author)
      ? post.author[0]
      : post.author;
    const responses = (post.post_responses ?? [])
      .slice()
      .sort(
        (a, b) =>
          new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
      )
      .map((r) => {
        const respAuthor = Array.isArray(r.author) ? r.author[0] : r.author;
        return {
          id: r.id,
          authorId: r.author_id,
          authorName: respAuthor?.display_name ?? "Member",
          authorAvatarUrl: avatarMap.get(r.author_id) ?? null,
          authorStreak: streakMap.get(r.author_id) ?? {
            currentStreak: 0,
            todayStatus: "PENDING" as const,
          },
          body: r.body,
          createdAt: r.created_at,
        };
      });

    const reactionMap = reactionsByPost.get(post.id);
    const reactions = reactionMap
      ? Array.from(reactionMap.entries()).map(([emoji, info]) => ({
          emoji,
          count: info.count,
          reactedByMe: info.reactedByMe,
        }))
      : [];

    return {
      id: post.id,
      authorId: post.author_id,
      authorName: authorRecord?.display_name ?? "Member",
      authorHandle: authorRecord?.handle ?? "member",
      authorAvatarUrl: avatarMap.get(post.author_id) ?? null,
      authorStreak: streakMap.get(post.author_id) ?? {
        currentStreak: 0,
        todayStatus: "PENDING" as const,
      },
      isMine: post.author_id === user.id,
      kind: post.kind as "photo" | "checkin",
      caption: post.caption ?? "",
      audience: post.audience as "all_friends" | "close_circle",
      hasMedia: Boolean(post.media_path),
      createdAt: post.created_at,
      seen: isPostSeen(post.id, post.created_at),
      reactions,
      responses,
    };
  });

  const unseenPosts = allPosts.filter((p) => !p.seen);
  const seenRecentCount = allPosts.length - unseenPosts.length;

  let posts = includeSeen ? allPosts : unseenPosts;

  // If deep-linked from a notification (`/?post=<id>`), place that post at the front even if previously seen
  if (pinPostId) {
    const target = allPosts.find((p) => p.id === pinPostId);
    if (target) {
      posts = [target, ...posts.filter((p) => p.id !== pinPostId)];
    }
  }

  return NextResponse.json(
    {
      authenticated: true,
      profile: profile
        ? { ...profile, avatarUrl: avatarMap.get(user.id) ?? null }
        : null,
      friendCount: friendCount ?? 0,
      seenRecentCount,
      showingSeen: includeSeen,
      liveStreaks,
      posts,
    },
    { headers: { "Cache-Control": "no-store, private" } }
  );
}

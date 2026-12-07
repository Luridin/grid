import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { fetchLiveStreaksMap } from "@/lib/live-streaks";

export async function GET() {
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

  // Collect all author & responder IDs to join against live user_streaks (Single Source of Truth)
  const streakUserIds: string[] = [user.id];
  for (const post of rawPosts ?? []) {
    streakUserIds.push(post.author_id);
    for (const r of post.post_responses ?? []) {
      streakUserIds.push(r.author_id);
    }
  }
  const streakMap = await fetchLiveStreaksMap(supabase, streakUserIds);
  const liveStreaks = Object.fromEntries(streakMap.entries());

  const posts = (rawPosts ?? []).map((post) => {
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
          authorStreak: streakMap.get(r.author_id) ?? {
            currentStreak: 0,
            todayStatus: "PENDING" as const,
          },
          body: r.body,
          createdAt: r.created_at,
        };
      });

    return {
      id: post.id,
      authorId: post.author_id,
      authorName: authorRecord?.display_name ?? "Member",
      authorHandle: authorRecord?.handle ?? "member",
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
      responses,
    };
  });

  return NextResponse.json(
    {
      authenticated: true,
      profile,
      friendCount: friendCount ?? 0,
      liveStreaks,
      posts,
    },
    { headers: { "Cache-Control": "no-store, private" } }
  );
}

import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { fetchLiveStreaksMap } from "@/lib/live-streaks";
import { fetchAvatarsMap } from "@/lib/avatars";
import { computeMemberAnalytics } from "@/lib/member-analytics";
import { dayOfWeekForIsoDate } from "@/lib/habit-metrics";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(
  request: Request,
  context: { params: Promise<{ identifier: string }> }
) {
  const { identifier } = await context.params;
  const rawIdentifier = decodeURIComponent(identifier).trim();

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ authenticated: false }, { status: 200 });
  }

  const { searchParams } = new URL(request.url);
  const todayIso =
    searchParams.get("date") || new Date().toISOString().slice(0, 10);

  const admin = createAdminSupabaseClient();

  // Resolve target member by UUID or handle
  let targetProfile: {
    id: string;
    display_name: string;
    handle: string;
    created_at: string;
  } | null = null;

  if (UUID_RE.test(rawIdentifier)) {
    const { data } = await admin
      .from("profiles")
      .select("id, display_name, handle, created_at")
      .eq("id", rawIdentifier)
      .maybeSingle();
    targetProfile = data;
  } else {
    const cleanHandle = rawIdentifier.toLowerCase().replace(/^@+/, "");
    const { data } = await admin
      .from("profiles")
      .select("id, display_name, handle, created_at")
      .eq("handle", cleanHandle)
      .maybeSingle();
    targetProfile = data;
  }

  if (!targetProfile) {
    return NextResponse.json(
      { authenticated: true, error: "Member not found." },
      { status: 404 }
    );
  }

  const isSelf = targetProfile.id === user.id;

  // Strict Circle access guardrail: only self or active, non-blocked connections
  if (!isSelf) {
    const [userA, userB] =
      user.id < targetProfile.id
        ? [user.id, targetProfile.id]
        : [targetProfile.id, user.id];

    const { data: conn } = await admin
      .from("connections")
      .select("status")
      .eq("user_a", userA)
      .eq("user_b", userB)
      .maybeSingle();

    if (!conn || conn.status !== "accepted") {
      return NextResponse.json(
        {
          authenticated: true,
          forbidden: true,
          error: "You can only view profiles of members in your circle.",
        },
        { status: 403 }
      );
    }
  }

  // Parallel Wave 1: Analytics + Habits + Timeline posts
  const [habitState, { data: rawPosts }] = await Promise.all([
    computeMemberAnalytics(admin, targetProfile.id, todayIso),
    admin
      .from("posts")
      .select(
        `
        id,
        kind,
        caption,
        audience,
        created_at,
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
      .eq("author_id", targetProfile.id)
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .limit(100),
  ]);

  const postIds = (rawPosts ?? []).map((p) => p.id);
  const relatedUserIds = new Set<string>([targetProfile.id, user.id]);
  for (const post of rawPosts ?? []) {
    for (const r of post.post_responses ?? []) {
      relatedUserIds.add(r.author_id);
    }
  }
  const relatedIdsArr = Array.from(relatedUserIds);

  // Parallel Wave 2: Live streaks, Avatars, Status text, and Grouped Post Reactions
  const [streakMap, avatarMap, statusColRes, reactionsRes] = await Promise.all([
    fetchLiveStreaksMap(supabase, relatedIdsArr),
    fetchAvatarsMap(admin, relatedIdsArr),
    admin
      .from("profiles")
      .select("status_text")
      .eq("id", targetProfile.id)
      .maybeSingle(),
    postIds.length > 0
      ? admin
          .from("post_reactions")
          .select("post_id, user_id, emoji")
          .in("post_id", postIds)
      : Promise.resolve({ data: [] }),
  ]);

  let statusText = "";
  if (!statusColRes.error && statusColRes.data) {
    statusText =
      (statusColRes.data as { status_text?: string | null }).status_text ?? "";
  } else {
    const { data: authTarget } = await admin.auth.admin.getUserById(
      targetProfile.id
    );
    if (typeof authTarget?.user?.user_metadata?.status_text === "string") {
      statusText = authTarget.user.user_metadata.status_text;
    }
  }

  // Group reactions by post
  const reactionsByPost = new Map<
    string,
    Map<string, { count: number; reactedByMe: boolean }>
  >();
  for (const r of reactionsRes.data ?? []) {
    const postMap = reactionsByPost.get(r.post_id) ?? new Map();
    const curr = postMap.get(r.emoji) ?? { count: 0, reactedByMe: false };
    curr.count += 1;
    if (r.user_id === user.id) curr.reactedByMe = true;
    postMap.set(r.emoji, curr);
    reactionsByPost.set(r.post_id, postMap);
  }

  const todayDow = dayOfWeekForIsoDate(todayIso);
  const activeCommitments = habitState.commitments.filter((c) => c.active);
  const habits = activeCommitments.map((c) => {
    const log = habitState.todayLogsByCommitment.get(c.id) ?? null;
    const isDueToday = (c.scheduled_days ?? []).includes(todayDow);
    return {
      id: c.id,
      activityType: c.activity_type,
      title: c.title,
      tier: c.tier,
      trackingMethod: c.tracking_method,
      dailyTarget: c.daily_target,
      targetUnit: c.target_unit,
      scheduledDays: c.scheduled_days ?? [],
      isDueToday,
      todayLog: log
        ? {
            status: log.status,
            durationMinutes: log.duration_minutes,
            amount: log.amount,
          }
        : null,
    };
  });

  const timeline = (rawPosts ?? []).map((post) => {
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
          authorHandle: respAuthor?.handle ?? null,
          authorAvatarUrl: avatarMap.get(r.author_id) ?? null,
          authorStreak: streakMap.get(r.author_id) ?? {
            currentStreak: 0,
            todayStatus: "PENDING" as const,
          },
          body: r.body,
          createdAt: r.created_at,
        };
      });

    const rMap = reactionsByPost.get(post.id);
    const reactions = rMap
      ? Array.from(rMap.entries()).map(([emoji, info]) => ({
          emoji,
          count: info.count,
          reactedByMe: info.reactedByMe,
        }))
      : [];

    return {
      id: post.id,
      kind: post.kind as "photo" | "checkin",
      caption: post.caption ?? "",
      audience: post.audience as "all_friends" | "close_circle",
      createdAt: post.created_at,
      reactions,
      responses,
    };
  });

  const liveStreak = streakMap.get(targetProfile.id) ?? {
    currentStreak: habitState.streak?.current_streak ?? 0,
    todayStatus: habitState.streak?.today_status ?? ("PENDING" as const),
  };

  return NextResponse.json(
    {
      authenticated: true,
      member: {
        id: targetProfile.id,
        displayName: targetProfile.display_name,
        handle: targetProfile.handle,
        avatarUrl: avatarMap.get(targetProfile.id) ?? null,
        statusText,
        joinedAt: targetProfile.created_at,
        isSelf,
        liveStreak,
      },
      todaySummary: habitState.todaySummary
        ? {
            date: todayIso,
            requiredCoreCount: habitState.todaySummary.required_core_count,
            completedCoreCount: habitState.todaySummary.completed_core_count,
            completedBonusCount: habitState.todaySummary.completed_bonus_count,
            status: habitState.todaySummary.status,
            xpEarned: habitState.todaySummary.xp_earned,
          }
        : null,
      habits,
      analytics: habitState.analytics,
      timeline,
      liveStreaks: Object.fromEntries(streakMap.entries()),
    },
    { headers: { "Cache-Control": "no-store, private" } }
  );
}

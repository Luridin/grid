import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { fetchLiveStreaksMap } from "@/lib/live-streaks";
import { fetchAvatarsMap } from "@/lib/avatars";

export async function GET() {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ authenticated: false }, { status: 200 });
  }

  const { data: rows, error } = await supabase
    .from("notifications")
    .select(
      `
      id,
      actor_id,
      kind,
      post_id,
      connection_id,
      preview,
      read_at,
      created_at,
      actor:profiles!notifications_actor_id_fkey (
        id,
        display_name,
        handle
      )
    `
    )
    .eq("recipient_id", user.id)
    .order("created_at", { ascending: false })
    .limit(30);

  if (error) {
    // Gracefully return empty if migration 005 hasn't been applied yet
    return NextResponse.json(
      { authenticated: true, unreadCount: 0, notifications: [] },
      { status: 200 }
    );
  }

  const actorIds = (rows ?? []).map((r) => r.actor_id);
  const [streakMap, avatarMap] = await Promise.all([
    fetchLiveStreaksMap(supabase, actorIds),
    fetchAvatarsMap(supabase, actorIds),
  ]);

  const notifications = (rows ?? []).map((r) => {
    const actor = Array.isArray(r.actor) ? r.actor[0] : r.actor;
    return {
      id: r.id,
      actorId: r.actor_id,
      actorName: actor?.display_name ?? "A friend",
      actorHandle: actor?.handle ?? "member",
      actorAvatarUrl: avatarMap.get(r.actor_id) ?? null,
      actorStreak: streakMap.get(r.actor_id) ?? {
        currentStreak: 0,
        todayStatus: "PENDING" as const,
      },
      kind: r.kind,
      postId: r.post_id,
      connectionId: r.connection_id,
      preview: r.preview,
      read: Boolean(r.read_at),
      createdAt: r.created_at,
    };
  });

  const unreadCount = notifications.filter((n) => !n.read).length;

  return NextResponse.json(
    {
      authenticated: true,
      unreadCount,
      notifications,
      liveStreaks: Object.fromEntries(streakMap.entries()),
    },
    { headers: { "Cache-Control": "no-store, private" } }
  );
}

export async function PATCH() {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  await supabase
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("recipient_id", user.id)
    .is("read_at", null);

  return NextResponse.json({ ok: true });
}

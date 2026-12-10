import { after, NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { sendNotificationAndPush } from "@/lib/notifications";

const ALLOWED_EMOJIS = new Set(["🔥", "💪", "👏", "⚡"]);

export async function POST(
  request: Request,
  context: { params: Promise<{ postId: string }> }
) {
  const { postId } = await context.params;
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let emoji = "";
  try {
    const body = (await request.json()) as { emoji?: string };
    emoji = body.emoji?.trim() ?? "";
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  if (!ALLOWED_EMOJIS.has(emoji)) {
    return NextResponse.json({ error: "Unsupported reaction." }, { status: 400 });
  }

  // Verify post visibility via RLS and check if user already reacted with this emoji
  const [{ data: post }, { data: existing }, { data: actorProfile }] =
    await Promise.all([
      supabase
        .from("posts")
        .select("id, author_id, caption")
        .eq("id", postId)
        .is("deleted_at", null)
        .maybeSingle(),
      supabase
        .from("post_reactions")
        .select("id")
        .eq("post_id", postId)
        .eq("user_id", user.id)
        .eq("emoji", emoji)
        .maybeSingle(),
      supabase
        .from("profiles")
        .select("display_name")
        .eq("id", user.id)
        .maybeSingle(),
    ]);

  if (!post) {
    return NextResponse.json({ error: "Post not found." }, { status: 404 });
  }

  if (existing) {
    await supabase.from("post_reactions").delete().eq("id", existing.id);
    return NextResponse.json({ ok: true, reacted: false, emoji });
  }

  const { error } = await supabase.from("post_reactions").insert({
    post_id: postId,
    user_id: user.id,
    emoji,
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  if (post.author_id !== user.id) {
    const actorName = actorProfile?.display_name ?? "A friend";
    const snippet = (post.caption ?? "").slice(0, 60);
    after(async () => {
      try {
        await sendNotificationAndPush({
          recipientId: post.author_id,
          actorId: user.id,
          kind: "reaction",
          postId: post.id,
          pushTitle: `${actorName} reacted ${emoji}`,
          preview: snippet ? `reacted ${emoji} to "${snippet}"` : `reacted ${emoji} to your post`,
          pushUrl: "/",
        });
      } catch {
        // Non-critical
      }
    });
  }

  return NextResponse.json({ ok: true, reacted: true, emoji }, { status: 201 });
}

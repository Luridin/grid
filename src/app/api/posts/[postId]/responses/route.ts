import { after, NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { sendNotificationAndPush } from "@/lib/notifications";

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

  let bodyText = "";
  try {
    const json = (await request.json()) as { body?: string };
    bodyText = json.body?.trim() ?? "";
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  if (!bodyText) {
    return NextResponse.json(
      { error: "Response cannot be empty." },
      { status: 400 }
    );
  }

  const [{ data: response, error }, { data: post }, { data: profile }] =
    await Promise.all([
      supabase
        .from("post_responses")
        .insert({
          post_id: postId,
          author_id: user.id,
          body: bodyText,
        })
        .select("id, created_at")
        .single(),
      supabase
        .from("posts")
        .select("id, author_id")
        .eq("id", postId)
        .is("deleted_at", null)
        .maybeSingle(),
      supabase
        .from("profiles")
        .select("circle_id, display_name")
        .eq("id", user.id)
        .maybeSingle(),
    ]);

  if (error || !response) {
    return NextResponse.json(
      { error: error?.message || "Could not post response." },
      { status: 403 }
    );
  }

  const actorName = profile?.display_name ?? "A friend";
  const circleId = profile?.circle_id ?? "circle_1";

  after(async () => {
    try {
      const bgSupabase = await createServerSupabaseClient();
      await bgSupabase.from("pilot_events").insert({
        user_id: user.id,
        circle_id: circleId,
        event_name: "post_responded",
        metadata: { post_id: postId, response_id: response.id },
      });

      if (post && post.author_id !== user.id) {
        await sendNotificationAndPush({
          recipientId: post.author_id,
          actorId: user.id,
          kind: "reply",
          postId: post.id,
          pushTitle: `${actorName} replied`,
          preview: `replied: "${bodyText.slice(0, 80)}"`,
          pushUrl: "/",
        });
      }
    } catch {
      // Non-critical
    }
  });

  return NextResponse.json({ ok: true, id: response.id }, { status: 201 });
}

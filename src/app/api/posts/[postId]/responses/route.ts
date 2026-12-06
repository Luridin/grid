import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";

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

  const { data: response, error } = await supabase
    .from("post_responses")
    .insert({
      post_id: postId,
      author_id: user.id,
      body: bodyText,
    })
    .select("id, created_at")
    .single();

  if (error || !response) {
    return NextResponse.json(
      { error: error?.message || "Could not post response." },
      { status: 403 }
    );
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("circle_id")
    .eq("id", user.id)
    .maybeSingle();

  await supabase.from("pilot_events").insert({
    user_id: user.id,
    circle_id: profile?.circle_id ?? "circle_1",
    event_name: "post_responded",
    metadata: { post_id: postId, response_id: response.id },
  });

  return NextResponse.json({ ok: true, id: response.id }, { status: 201 });
}

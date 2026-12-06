import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const formData = await request.formData();
  const caption = String(formData.get("caption") ?? "").trim();
  const audience =
    formData.get("audience") === "close_circle"
      ? "close_circle"
      : "all_friends";
  const commitmentLogIdRaw = formData.get("commitmentLogId");
  const commitmentLogId =
    typeof commitmentLogIdRaw === "string" && commitmentLogIdRaw.trim()
      ? commitmentLogIdRaw.trim()
      : null;

  const fileEntry = formData.get("file");
  if (fileEntry instanceof File && fileEntry.size > 0) {
    return NextResponse.json(
      { error: "Photo sharing is currently disabled." },
      { status: 400 }
    );
  }

  if (!caption) {
    return NextResponse.json(
      { error: "Write a short note before posting." },
      { status: 400 }
    );
  }

  const { data: post, error: insertError } = await supabase
    .from("posts")
    .insert({
      author_id: user.id,
      kind: "checkin",
      caption,
      audience,
      media_path: null,
      commitment_log_id: commitmentLogId,
    })
    .select("id, created_at")
    .single();

  if (insertError || !post) {
    return NextResponse.json(
      { error: insertError?.message || "Failed to publish post." },
      { status: 500 }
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
    event_name: "post_published",
    metadata: { post_id: post.id, kind: "checkin", has_media: false },
  });

  return NextResponse.json({ ok: true, id: post.id }, { status: 201 });
}

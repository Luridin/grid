import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const ALLOWED_MIME_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/heic": "heic",
  "image/heif": "heif",
};

const MAX_FILE_BYTES = 8 * 1024 * 1024; // 8 MB

export async function POST(request: Request) {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const formData = await request.formData();
  const kind = formData.get("kind") === "photo" ? "photo" : "checkin";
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
  const file =
    fileEntry instanceof File && fileEntry.size > 0 ? fileEntry : null;

  if (!caption && !file) {
    return NextResponse.json(
      { error: "Add a photo or a short note before sharing." },
      { status: 400 }
    );
  }

  let mediaPath: string | null = null;

  if (file) {
    const ext = ALLOWED_MIME_TYPES[file.type];
    if (!ext) {
      return NextResponse.json(
        { error: "Unsupported image format. Use JPG, PNG, WebP, or HEIC." },
        { status: 400 }
      );
    }
    if (file.size > MAX_FILE_BYTES) {
      return NextResponse.json(
        { error: "Image must be 8 MB or smaller." },
        { status: 400 }
      );
    }

    mediaPath = `${user.id}/${crypto.randomUUID()}.${ext}`;
    const bytes = await file.arrayBuffer();
    const { error: uploadError } = await supabase.storage
      .from("post-media")
      .upload(mediaPath, bytes, {
        contentType: file.type,
        upsert: false,
      });

    if (uploadError) {
      return NextResponse.json(
        { error: uploadError.message || "Failed to upload private photo." },
        { status: 500 }
      );
    }
  }

  const { data: post, error: insertError } = await supabase
    .from("posts")
    .insert({
      author_id: user.id,
      kind: file ? "photo" : kind,
      caption: caption || null,
      audience,
      media_path: mediaPath,
      commitment_log_id: commitmentLogId,
    })
    .select("id, created_at")
    .single();

  if (insertError || !post) {
    if (mediaPath) {
      await supabase.storage.from("post-media").remove([mediaPath]);
    }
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
    metadata: { post_id: post.id, kind: file ? "photo" : kind, has_media: Boolean(mediaPath) },
  });

  return NextResponse.json({ ok: true, id: post.id }, { status: 201 });
}

import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

/**
 * Authenticated media endpoint that enforces Grid's media-layer privacy guarantee:
 * - Unauthenticated users get 401
 * - Blocked or removed connections immediately get 404 via RLS
 * - Deleted posts immediately get 404
 * - Authorized viewers get a 307 redirect (or JSON with ?format=json) to a 60s signed URL
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ postId: string }> }
) {
  const { postId } = await context.params;
  const { searchParams } = new URL(request.url);
  const wantsJson = searchParams.get("format") === "json";

  let supabase;
  try {
    supabase = await createServerSupabaseClient();
  } catch {
    return NextResponse.json(
      { error: "Supabase is not configured yet." },
      { status: 503 }
    );
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data: post, error: postError } = await supabase
    .from("posts")
    .select("id, media_path, deleted_at")
    .eq("id", postId)
    .is("deleted_at", null)
    .maybeSingle();

  if (postError || !post || !post.media_path) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const admin = createAdminSupabaseClient();
  const { data: signed, error: signError } = await admin.storage
    .from("post-media")
    .createSignedUrl(post.media_path, 60);

  if (signError || !signed?.signedUrl) {
    return NextResponse.json(
      { error: "Could not issue media URL" },
      { status: 500 }
    );
  }

  if (wantsJson) {
    return NextResponse.json(
      { url: signed.signedUrl, expiresIn: 60 },
      { headers: { "Cache-Control": "no-store, private" } }
    );
  }

  return NextResponse.redirect(signed.signedUrl, {
    status: 307,
    headers: {
      "Cache-Control": "no-store, private",
    },
  });
}

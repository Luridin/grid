import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

/**
 * Deleting a post removes it from the feed AND deletes its private storage
 * object so its direct link and media URL immediately stop working.
 *
 * Uses the server-side admin client for the soft-delete UPDATE after verifying
 * ownership, because PostgreSQL RLS enforces `posts_select_visible`
 * (`deleted_at IS NULL`) on updated rows.
 */
export async function DELETE(
  _request: Request,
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

  const admin = createAdminSupabaseClient();

  const { data: existing, error: lookupError } = await admin
    .from("posts")
    .select("id, author_id, media_path, deleted_at")
    .eq("id", postId)
    .eq("author_id", user.id)
    .is("deleted_at", null)
    .maybeSingle();

  if (lookupError) {
    return NextResponse.json({ error: lookupError.message }, { status: 500 });
  }

  if (!existing) {
    return NextResponse.json({ error: "Post not found." }, { status: 404 });
  }

  const { error: deleteError } = await admin
    .from("posts")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", postId)
    .eq("author_id", user.id);

  if (deleteError) {
    return NextResponse.json({ error: deleteError.message }, { status: 500 });
  }

  if (existing.media_path) {
    await admin.storage.from("post-media").remove([existing.media_path]);
  }

  return NextResponse.json({ ok: true });
}

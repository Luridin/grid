import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { avatarStoragePath } from "@/lib/avatars";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(
  _request: Request,
  context: { params: Promise<{ userId: string }> }
) {
  const { userId } = await context.params;
  if (!UUID_RE.test(userId)) {
    return new NextResponse("Not found", { status: 404 });
  }

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return new NextResponse("Unauthorized", { status: 401 });
  }

  const admin = createAdminSupabaseClient();

  // Privacy guard: only self, accepted connections, or pending introductions (never blocked or strangers)
  if (user.id !== userId) {
    const [userA, userB] =
      user.id < userId ? [user.id, userId] : [userId, user.id];
    const { data: conn } = await admin
      .from("connections")
      .select("status")
      .eq("user_a", userA)
      .eq("user_b", userB)
      .maybeSingle();

    if (!conn || (conn.status !== "accepted" && conn.status !== "pending")) {
      return new NextResponse("Forbidden", { status: 403 });
    }
  }

  const { data: blob, error } = await admin.storage
    .from("post-media")
    .download(avatarStoragePath(userId));

  if (error || !blob) {
    return new NextResponse("Not found", { status: 404 });
  }

  const arrayBuffer = await blob.arrayBuffer();
  return new NextResponse(arrayBuffer, {
    status: 200,
    headers: {
      "Content-Type": blob.type || "image/jpeg",
      "Cache-Control": "private, max-age=86400, stale-while-revalidate=604800",
    },
  });
}

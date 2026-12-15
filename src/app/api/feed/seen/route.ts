import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_STORED_PREFIXES = 50;

type SeenRequestBody = {
  postIds?: string[];
  seenBefore?: string | null;
};

export async function POST(request: Request) {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: SeenRequestBody;
  try {
    body = (await request.json()) as SeenRequestBody;
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  const validPostIds = Array.isArray(body.postIds)
    ? Array.from(
        new Set(
          body.postIds
            .map((id) => (typeof id === "string" ? id.trim() : ""))
            .filter((id) => UUID_RE.test(id))
        )
      ).slice(0, 60)
    : [];

  let requestedSeenBeforeIso: string | null = null;
  if (typeof body.seenBefore === "string" && body.seenBefore.trim()) {
    const parsedMs = Date.parse(body.seenBefore.trim());
    if (Number.isFinite(parsedMs)) {
      requestedSeenBeforeIso = new Date(parsedMs).toISOString();
    }
  }

  if (validPostIds.length === 0 && !requestedSeenBeforeIso) {
    return NextResponse.json({ ok: true });
  }

  const nowIso = new Date().toISOString();

  // 1. Write to public.post_views when Migration 008 is applied (non-blocking fallback if not yet applied)
  if (validPostIds.length > 0) {
    const rows = validPostIds.map((postId) => ({
      user_id: user.id,
      post_id: postId,
      seen_at: nowIso,
    }));
    await supabase
      .from("post_views")
      .upsert(rows, { onConflict: "user_id,post_id" });
  }

  // 2. Mirror compact watermark + 8-char post ID prefixes (<500 bytes max) in user_metadata
  //    so unseen-only feed works immediately across reloads & devices even before Migration 008.
  try {
    const admin = createAdminSupabaseClient();
    const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
    const existingBeforeStr =
      typeof meta.feed_seen_before === "string" ? meta.feed_seen_before : null;
    const existingBeforeMs = existingBeforeStr
      ? Date.parse(existingBeforeStr)
      : 0;
    const requestedBeforeMs = requestedSeenBeforeIso
      ? Date.parse(requestedSeenBeforeIso)
      : 0;

    const nextBeforeMs = Math.max(
      Number.isFinite(existingBeforeMs) ? existingBeforeMs : 0,
      Number.isFinite(requestedBeforeMs) ? requestedBeforeMs : 0
    );
    const nextSeenBefore =
      nextBeforeMs > 0 ? new Date(nextBeforeMs).toISOString() : null;

    const advancedWatermark =
      Number.isFinite(requestedBeforeMs) &&
      requestedBeforeMs > 0 &&
      requestedBeforeMs >=
        (Number.isFinite(existingBeforeMs) ? existingBeforeMs : 0);

    const existingPrefixes = Array.isArray(meta.feed_seen_p)
      ? meta.feed_seen_p.filter(
          (p): p is string => typeof p === "string" && p.length === 8
        )
      : [];

    // When the user catches up to the top of the feed (advancing the watermark),
    // all older posts are covered by `feed_seen_before`, keeping metadata tiny (~30 bytes).
    const basePrefixes = advancedWatermark ? [] : existingPrefixes;
    const incomingPrefixes = advancedWatermark
      ? []
      : validPostIds.map((id) => id.slice(0, 8).toLowerCase());

    const mergedPrefixes = Array.from(
      new Set([...basePrefixes, ...incomingPrefixes])
    ).slice(-MAX_STORED_PREFIXES);

    await admin.auth.admin.updateUserById(user.id, {
      user_metadata: {
        ...meta,
        feed_seen_before: nextSeenBefore,
        feed_seen_p: mergedPrefixes,
      },
    });
  } catch {
    // Non-critical if service role key is unavailable locally
  }

  return NextResponse.json({ ok: true });
}

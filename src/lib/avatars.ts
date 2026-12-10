import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

export function avatarStoragePath(userId: string): string {
  return `avatars/${userId}.jpg`;
}

/**
 * Fetches a map of userId -> private avatar URL (`/api/avatars/<id>?v=<ver>`).
 * Uses `profiles.avatar_url` when Migration 006 is applied, and seamlessly falls
 * back to listing `post-media/avatars` when Migration 006 has not been run yet.
 */
export async function fetchAvatarsMap(
  client: SupabaseClient,
  userIds: string[]
): Promise<Map<string, string | null>> {
  const uniqueIds = Array.from(new Set(userIds.filter(Boolean)));
  const map = new Map<string, string | null>();
  if (uniqueIds.length === 0) return map;

  const { data, error } = await client
    .from("profiles")
    .select("id, avatar_url")
    .in("id", uniqueIds);

  if (!error && data) {
    for (const row of data) {
      map.set(
        row.id as string,
        typeof row.avatar_url === "string" && row.avatar_url.length > 0
          ? row.avatar_url
          : null
      );
    }
    return map;
  }

  // Fallback before Migration 006 is applied: resolve from private Storage folder
  try {
    const admin = createAdminSupabaseClient();
    const { data: files } = await admin.storage
      .from("post-media")
      .list("avatars", { limit: 1000 });

    if (files && files.length > 0) {
      const wanted = new Set(uniqueIds);
      for (const file of files) {
        if (!file.name.endsWith(".jpg")) continue;
        const id = file.name.slice(0, -4);
        if (!wanted.has(id)) continue;
        const ver = file.updated_at || file.created_at || "1";
        map.set(id, `/api/avatars/${id}?v=${encodeURIComponent(ver)}`);
      }
    }
  } catch {
    // Non-critical fallback — initials avatar renders cleanly
  }

  return map;
}

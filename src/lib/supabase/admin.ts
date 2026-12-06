import { createClient } from "@supabase/supabase-js";

/**
 * Server-only admin client using the Supabase service role key.
 * Use ONLY in Route Handlers / Server Actions for privileged workflows:
 * - Atomic invite redemption before a user session exists
 * - Issuing short-lived signed URLs after verifying connection/block state
 * - Permanent account deletion and storage cleanup
 */
export function createAdminSupabaseClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceRoleKey) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local"
    );
  }

  return createClient(url, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

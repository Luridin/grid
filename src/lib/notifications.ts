import * as webpush from "web-push";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

export type NotificationKind =
  | "reaction"
  | "reply"
  | "nudge"
  | "intro_request"
  | "intro_accepted";

function parseTimeToMinutes(hhmm: string | null | undefined, fallback: number): number {
  if (!hhmm) return fallback;
  const [h, m] = hhmm.split(":").map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return fallback;
  return h * 60 + m;
}

/**
 * Checks whether the recipient's current local wall-clock time falls inside
 * their configured quiet hours (handles overnight windows like 22:00 -> 07:00).
 */
function isInQuietHours(
  timezone: string | null | undefined,
  quietStart: string | null | undefined,
  quietEnd: string | null | undefined
): boolean {
  try {
    const tz = timezone || "Asia/Kolkata";
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: tz,
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).formatToParts(new Date());

    const hour = Number(parts.find((p) => p.type === "hour")?.value ?? 12);
    const minute = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
    const nowMins = hour * 60 + minute;

    const startMins = parseTimeToMinutes(quietStart, 22 * 60);
    const endMins = parseTimeToMinutes(quietEnd, 7 * 60);

    if (startMins === endMins) return false;
    if (startMins < endMins) {
      return nowMins >= startMins && nowMins < endMins;
    }
    // Overnight window (e.g., 22:00 to 07:00)
    return nowMins >= startMins || nowMins < endMins;
  } catch {
    return false;
  }
}

let vapidConfigured = false;
function ensureVapidConfigured(): boolean {
  if (vapidConfigured) return true;
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
  const subject =
    process.env.VAPID_SUBJECT?.trim() || "mailto:founder@grid.app";

  if (!publicKey || !privateKey) return false;
  webpush.setVapidDetails(subject, publicKey, privateKey);
  vapidConfigured = true;
  return true;
}

/**
 * Writes an in-app notification row AND sends a Web Push notification if:
 * - Recipient has notifications enabled
 * - Recipient is outside their quiet hours
 * - VAPID keys are configured and recipient has registered push devices
 */
export async function sendNotificationAndPush(params: {
  recipientId: string;
  actorId: string;
  kind: NotificationKind;
  preview: string;
  pushTitle: string;
  pushUrl?: string;
  postId?: string | null;
  connectionId?: string | null;
}) {
  if (params.recipientId === params.actorId) return;

  const admin = createAdminSupabaseClient();

  // 1. Always record the in-app notification (drives live Realtime Activity bell)
  await admin.from("notifications").insert({
    recipient_id: params.recipientId,
    actor_id: params.actorId,
    kind: params.kind,
    post_id: params.postId ?? null,
    connection_id: params.connectionId ?? null,
    preview: params.preview,
  });

  // 2. Send Web Push only when configured and outside recipient quiet hours
  if (!ensureVapidConfigured()) return;

  const [{ data: recipient }, { data: subscriptions }] = await Promise.all([
    admin
      .from("profiles")
      .select("notifications_enabled, quiet_hours_start, quiet_hours_end, timezone")
      .eq("id", params.recipientId)
      .maybeSingle(),
    admin
      .from("push_subscriptions")
      .select("id, endpoint, p256dh, auth")
      .eq("user_id", params.recipientId),
  ]);

  if (!recipient?.notifications_enabled) return;
  if (
    isInQuietHours(
      recipient.timezone,
      recipient.quiet_hours_start,
      recipient.quiet_hours_end
    )
  ) {
    return;
  }

  if (!subscriptions || subscriptions.length === 0) return;

  const payload = JSON.stringify({
    title: params.pushTitle,
    body: params.preview,
    url: params.pushUrl ?? "/",
  });

  const staleIds: string[] = [];
  await Promise.all(
    subscriptions.map(async (sub) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          payload
        );
      } catch (err: unknown) {
        const statusCode = (err as { statusCode?: number })?.statusCode;
        if (statusCode === 404 || statusCode === 410) {
          staleIds.push(sub.id);
        }
      }
    })
  );

  if (staleIds.length > 0) {
    await admin.from("push_subscriptions").delete().in("id", staleIds);
  }
}

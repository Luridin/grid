import {
  clearClientCache,
  getCachedAgeMs,
  setCached,
} from "@/lib/client-cache";
import type { LiveStreakBadgeData } from "@/lib/live-streaks";

function getLocalDateAndHour() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return {
    date: `${y}-${m}-${d}`,
    hour: now.getHours(),
  };
}

let prewarmedInSession = false;

export function resetPrewarmFlag() {
  prewarmedInSession = false;
}

/**
 * Quietly pre-warms the other 4 tab APIs in the background right after the
 * opening screen renders, so the very first tap on any tab opens in 0ms.
 */
export async function prewarmAllTabCaches(
  currentPathname: string,
  onHydrateStreaks?: (map: Record<string, LiveStreakBadgeData>) => void
): Promise<void> {
  if (prewarmedInSession) return;
  prewarmedInSession = true;

  const { date, hour } = getLocalDateAndHour();

  const targets = [
    { key: "feed", path: "/", url: "/api/feed" },
    {
      key: "today",
      path: "/today",
      url: `/api/today?date=${encodeURIComponent(date)}&hour=${hour}`,
    },
    { key: "account", path: "/account", url: "/api/account" },
    { key: "circle", path: "/account", url: "/api/circle" },
    { key: "timeline", path: "/account", url: "/api/timeline" },
  ];

  const toFetch = targets.filter((t) => {
    const isCurrent =
      t.path === "/"
        ? currentPathname === "/"
        : currentPathname.startsWith(t.path);
    if (isCurrent) return false;
    return getCachedAgeMs(t.key) > 30_000;
  });

  if (toFetch.length === 0) return;

  await Promise.allSettled(
    toFetch.map(async (target) => {
      try {
        const res = await fetch(target.url, { cache: "no-store" });
        if (!res.ok) return;
        const data = (await res.json()) as {
          authenticated?: boolean;
          liveStreaks?: Record<string, LiveStreakBadgeData>;
          userId?: string;
          liveStreak?: LiveStreakBadgeData;
        };
        if (data.authenticated === false) {
          clearClientCache();
          prewarmedInSession = false;
          return;
        }
        setCached(target.key, data);
        if (onHydrateStreaks) {
          if (data.liveStreaks) {
            onHydrateStreaks(data.liveStreaks);
          } else if (data.userId && data.liveStreak) {
            onHydrateStreaks({ [data.userId]: data.liveStreak });
          }
        }
      } catch {
        // Non-critical background prefetch
      }
    })
  );
}

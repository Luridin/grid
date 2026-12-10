/**
 * Two-tier stale-while-revalidate client cache (in-memory RAM + localStorage).
 *
 * - RAM Map powers 0ms tab switching across Feed, Circle, Today, Timeline, and Account.
 * - localStorage persists snapshots across cold app launches (24h TTL) and is hydrated
 *   right after mount so SSR hydration never mismatches.
 * - Cleared completely on sign-out, account deletion, login, and invite redemption.
 */

const STORAGE_PREFIX = "grid_cache_v1:";
const DEFAULT_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

type StoredEnvelope<T> = {
  savedAt: number;
  data: T;
};

const memoryCache = new Map<string, unknown>();
const memoryTimestamps = new Map<string, number>();

export function getCached<T>(key: string): T | undefined {
  return memoryCache.get(key) as T | undefined;
}

export function getCachedAgeMs(key: string): number {
  const ts = memoryTimestamps.get(key);
  if (ts === undefined) return Number.POSITIVE_INFINITY;
  return Math.max(0, Date.now() - ts);
}

export function setCached<T>(key: string, value: T): void {
  const now = Date.now();
  memoryCache.set(key, value);
  memoryTimestamps.set(key, now);

  if (typeof window === "undefined") return;
  try {
    const envelope: StoredEnvelope<T> = { savedAt: now, data: value };
    window.localStorage.setItem(
      `${STORAGE_PREFIX}${key}`,
      JSON.stringify(envelope)
    );
  } catch {
    // Ignore storage quota / private mode errors
  }
}

export function readPersistedCache<T>(key: string): T | undefined {
  if (memoryCache.has(key)) {
    return memoryCache.get(key) as T;
  }
  if (typeof window === "undefined") return undefined;

  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${key}`);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as StoredEnvelope<T>;
    if (
      !parsed ||
      typeof parsed.savedAt !== "number" ||
      Date.now() - parsed.savedAt > DEFAULT_TTL_MS
    ) {
      window.localStorage.removeItem(`${STORAGE_PREFIX}${key}`);
      return undefined;
    }
    memoryCache.set(key, parsed.data);
    memoryTimestamps.set(key, parsed.savedAt);
    return parsed.data;
  } catch {
    return undefined;
  }
}

/**
 * Hydrates all valid localStorage snapshots into RAM after initial React hydration,
 * so tapping any tab immediately renders in 0ms without hydration mismatches.
 */
export function hydrateClientCache(): void {
  if (typeof window === "undefined") return;
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const storageKey = window.localStorage.key(i);
      if (!storageKey || !storageKey.startsWith(STORAGE_PREFIX)) continue;

      const cacheKey = storageKey.slice(STORAGE_PREFIX.length);
      if (memoryCache.has(cacheKey)) continue;

      const raw = window.localStorage.getItem(storageKey);
      if (!raw) continue;

      try {
        const parsed = JSON.parse(raw) as StoredEnvelope<unknown>;
        if (
          !parsed ||
          typeof parsed.savedAt !== "number" ||
          Date.now() - parsed.savedAt > DEFAULT_TTL_MS
        ) {
          keysToRemove.push(storageKey);
          continue;
        }
        memoryCache.set(cacheKey, parsed.data);
        memoryTimestamps.set(cacheKey, parsed.savedAt);
      } catch {
        keysToRemove.push(storageKey);
      }
    }

    for (const k of keysToRemove) {
      window.localStorage.removeItem(k);
    }
  } catch {
    // Ignore private browsing / storage errors
  }
}

export function deleteCached(keys: string[]): void {
  for (const key of keys) {
    memoryCache.delete(key);
    memoryTimestamps.delete(key);
    if (typeof window !== "undefined") {
      try {
        window.localStorage.removeItem(`${STORAGE_PREFIX}${key}`);
      } catch {
        // ignore
      }
    }
  }
}

export function clearClientCache(): void {
  memoryCache.clear();
  memoryTimestamps.clear();

  if (typeof window === "undefined") return;
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith(STORAGE_PREFIX)) {
        keysToRemove.push(k);
      }
    }
    for (const k of keysToRemove) {
      window.localStorage.removeItem(k);
    }
  } catch {
    // ignore
  }
}

/**
 * Lightweight in-memory stale-while-revalidate cache so switching between
 * Feed, Circle, Today, Timeline, Account, and Analytics renders in 0ms
 * with zero blank loading spinners, while silently refreshing in the background.
 */
const cache = new Map<string, unknown>();

export function getCached<T>(key: string): T | undefined {
  return cache.get(key) as T | undefined;
}

export function setCached<T>(key: string, value: T): void {
  cache.set(key, value);
}

export function deleteCached(keys: string[]): void {
  for (const key of keys) {
    cache.delete(key);
  }
}

export function clearClientCache(): void {
  cache.clear();
}

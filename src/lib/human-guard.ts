/**
 * Human-Only Guardrails for Grid
 * - Blocks headless browsers, CLI scripts, and known AI agents
 * - Enforces same-origin Fetch Metadata & Origin headers on mutating API routes
 * - Applies lightweight sliding-window rate limits per IP
 * - Verifies Cloudflare Turnstile human tokens on auth routes when configured
 */

const BLOCKED_UA_PATTERN =
  /(headlesschrome|playwright|puppeteer|selenium|webdriver|phantomjs|cypress|browser-?use|computer-?use|stagehand|gptbot|chatgpt|oai-searchbot|claudebot|claude-web|anthropic|perplexitybot|google-extended|ccbot|bytespider|amazonbot|meta-externalagent|applebot-extended|python-requests|python-urllib|httpx|aiohttp|scrapy|curl\/|wget\/|go-http-client|axios\/|node-fetch|undici|postmanruntime|insomnia|libwww-perl|java\/\d)/i;

const MUTATING_METHODS = new Set(["POST", "PATCH", "PUT", "DELETE"]);

// Sliding-window rate limit buckets (in-memory per edge/serverless isolate)
const rateBuckets = new Map<string, number[]>();
const MAX_BUCKETS = 2000;

function pruneBucketsIfNeeded(now: number) {
  if (rateBuckets.size <= MAX_BUCKETS) return;
  for (const [key, stamps] of rateBuckets.entries()) {
    const fresh = stamps.filter((t) => now - t < 60_000);
    if (fresh.length === 0) {
      rateBuckets.delete(key);
    } else {
      rateBuckets.set(key, fresh);
    }
  }
}

export function getClientIp(headers: Headers): string {
  const cfIp = headers.get("cf-connecting-ip");
  if (cfIp) return cfIp.trim();
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]?.trim() || "unknown";
  return headers.get("x-real-ip")?.trim() || "unknown";
}

export function isBlockedAutomatedAgent(headers: Headers): boolean {
  const ua = headers.get("user-agent")?.trim() ?? "";
  const secChUa = headers.get("sec-ch-ua") ?? "";

  // Reject missing or trivially tiny user agents (typical of raw scripts)
  if (ua.length < 12) return true;

  if (BLOCKED_UA_PATTERN.test(ua)) return true;
  if (/headlesschrome/i.test(secChUa)) return true;

  return false;
}

export function isSameOriginMutation(
  method: string,
  headers: Headers
): boolean {
  if (!MUTATING_METHODS.has(method.toUpperCase())) return true;

  // Fetch Metadata (supported by modern Chrome/Android TWA/Firefox/Safari)
  const fetchSite = headers.get("sec-fetch-site")?.toLowerCase();
  if (fetchSite && fetchSite !== "same-origin") {
    return false;
  }

  // Strict Origin host verification
  const origin = headers.get("origin");
  const host = (
    headers.get("x-forwarded-host") ||
    headers.get("host") ||
    ""
  ).toLowerCase();

  if (origin && host) {
    try {
      const originHost = new URL(origin).host.toLowerCase();
      if (originHost !== host) {
        return false;
      }
    } catch {
      return false;
    }
  }

  return true;
}

export function checkRateLimit(
  bucketKey: string,
  limit: number,
  windowMs: number
): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  pruneBucketsIfNeeded(now);

  const existing = rateBuckets.get(bucketKey) ?? [];
  const recent = existing.filter((t) => now - t < windowMs);

  if (recent.length >= limit) {
    const oldest = recent[0] ?? now;
    const retryAfterSec = Math.max(
      1,
      Math.ceil((windowMs - (now - oldest)) / 1000)
    );
    rateBuckets.set(bucketKey, recent);
    return { allowed: false, retryAfterSec };
  }

  recent.push(now);
  rateBuckets.set(bucketKey, recent);
  return { allowed: true, retryAfterSec: 0 };
}

/**
 * Verifies a Cloudflare Turnstile token when `TURNSTILE_SECRET_KEY` is configured.
 * If `TURNSTILE_SECRET_KEY` is unset, returns `{ ok: true }` so local/pilot environments
 * keep working seamlessly until Turnstile keys are added.
 */
export async function verifyTurnstileToken(
  token: string | undefined | null,
  remoteIp?: string
): Promise<{ ok: boolean; error?: string }> {
  const secret = process.env.TURNSTILE_SECRET_KEY?.trim();
  if (!secret) {
    return { ok: true };
  }

  const trimmed = token?.trim() ?? "";
  if (!trimmed) {
    return {
      ok: false,
      error: "Please complete the human verification check and try again.",
    };
  }

  try {
    const body = new URLSearchParams({
      secret,
      response: trimmed,
    });
    if (remoteIp && remoteIp !== "unknown") {
      body.set("remoteip", remoteIp);
    }

    const res = await fetch(
      "https://challenges.cloudflare.com/turnstile/v0/siteverify",
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body,
      }
    );

    const data = (await res.json()) as { success?: boolean };
    if (!res.ok || !data.success) {
      return {
        ok: false,
        error: "Human verification failed. Please refresh and try again.",
      };
    }

    return { ok: true };
  } catch {
    return {
      ok: false,
      error: "Could not verify human check right now. Please try again.",
    };
  }
}

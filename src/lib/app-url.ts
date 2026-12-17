export const CANONICAL_APP_ORIGIN = "https://app.gridapp.win";
export const CANONICAL_WEBSITE_ORIGIN = "https://gridapp.win";

function normalizeCandidateOrigin(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim().replace(/\/+$/, "");
  if (!trimmed) return null;

  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();

    // Never emit legacy *.vercel.app deployment hosts or the marketing root domain
    // for application routes like /invite/[code]
    if (
      host.endsWith(".vercel.app") ||
      host === "gridapp.win" ||
      host === "www.gridapp.win"
    ) {
      return CANONICAL_APP_ORIGIN;
    }

    const isLocalhost = host === "localhost" || host === "127.0.0.1";
    if (isLocalhost) {
      return process.env.NODE_ENV === "development"
        ? parsed.origin
        : CANONICAL_APP_ORIGIN;
    }

    return parsed.origin;
  } catch {
    return null;
  }
}

/**
 * Resolves the canonical public origin for the Grid web/mobile application (`https://app.gridapp.win`),
 * ensuring per-user invite links never leak `*.vercel.app` URLs even when copied inside an older
 * Android TWA build or Vercel deployment URL.
 */
export function getCanonicalAppOrigin(runtimeOrigin?: string | null): string {
  const fromEnv = normalizeCandidateOrigin(process.env.NEXT_PUBLIC_APP_URL);
  if (fromEnv) {
    // In production, always prefer the canonical app domain over a leftover localhost env
    if (
      process.env.NODE_ENV === "production" &&
      (fromEnv.includes("localhost") || fromEnv.includes("127.0.0.1"))
    ) {
      return CANONICAL_APP_ORIGIN;
    }
    return fromEnv;
  }

  const fromRuntime = normalizeCandidateOrigin(runtimeOrigin);
  if (fromRuntime) {
    return fromRuntime;
  }

  return CANONICAL_APP_ORIGIN;
}

export function buildInviteUrl(
  code: string,
  runtimeOrigin?: string | null
): string {
  const origin = getCanonicalAppOrigin(runtimeOrigin);
  return `${origin}/invite/${encodeURIComponent(code.trim())}`;
}

export function formatInviteDisplayUrl(
  code: string,
  runtimeOrigin?: string | null
): string {
  return buildInviteUrl(code, runtimeOrigin).replace(/^https?:\/\//i, "");
}

export function extractInviteCode(rawInput: string): string {
  const trimmed = rawInput.trim();
  if (!trimmed) return "";
  const match = trimmed.match(/\/invite\/([^/?#\s]+)/i);
  if (match?.[1]) {
    try {
      return decodeURIComponent(match[1]).trim();
    } catch {
      return match[1].trim();
    }
  }
  return trimmed;
}

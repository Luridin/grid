import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import {
  checkRateLimit,
  getClientIp,
  isBlockedAutomatedAgent,
  isSameOriginMutation,
} from "@/lib/human-guard";

const AUTH_API_PREFIXES = [
  "/api/auth/login",
  "/api/auth/redeem",
  "/api/invites/validate",
];

const MUTATING_METHODS = new Set(["POST", "PATCH", "PUT", "DELETE"]);

/**
 * 1. Enforces fast, zero-DB anti-agent / anti-script guardrails on both pages and `/api/*`.
 * 2. Only refreshes Supabase SSR cookies on document/page navigations (skipping `/api/*`
 *    so we never add a duplicate `auth.getUser()` network round-trip on API calls).
 */
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isApi = pathname.startsWith("/api/");

  // Block headless browsers, CLI scripts, and known AI agent user-agents
  if (isBlockedAutomatedAgent(request.headers)) {
    return NextResponse.json(
      { error: "Automated clients and AI agents are not allowed on Grid." },
      { status: 403 }
    );
  }

  // Enforce strict same-origin Fetch Metadata & Origin checks on mutating API calls
  // (Public /api/waitlist handles its own CORS allowlist + honeypot so the marketing site can POST to it.)
  const isPublicWaitlist = pathname === "/api/waitlist";
  if (
    isApi &&
    !isPublicWaitlist &&
    !isSameOriginMutation(request.method, request.headers)
  ) {
    return NextResponse.json(
      { error: "Cross-origin or direct scripted API calls are blocked." },
      { status: 403 }
    );
  }

  // Lightweight per-IP sliding-window rate limits
  if (isApi) {
    const ip = getClientIp(request.headers);
    const isAuthRoute = AUTH_API_PREFIXES.some((p) => pathname.startsWith(p));

    if (isPublicWaitlist && request.method.toUpperCase() === "POST") {
      const limit = checkRateLimit(`waitlist:${ip}`, 5, 10 * 60_000);
      if (!limit.allowed) {
        return NextResponse.json(
          { error: "Too many waitlist requests. Please try again shortly." },
          {
            status: 429,
            headers: { "Retry-After": String(limit.retryAfterSec) },
          }
        );
      }
    } else if (isAuthRoute) {
      const limit = checkRateLimit(`auth:${ip}`, 12, 60_000);
      if (!limit.allowed) {
        return NextResponse.json(
          { error: "Too many attempts. Please wait a moment and try again." },
          {
            status: 429,
            headers: { "Retry-After": String(limit.retryAfterSec) },
          }
        );
      }
    } else if (MUTATING_METHODS.has(request.method.toUpperCase())) {
      const limit = checkRateLimit(`write:${ip}`, 45, 60_000);
      if (!limit.allowed) {
        return NextResponse.json(
          { error: "Slow down — too many actions in a short time." },
          {
            status: 429,
            headers: { "Retry-After": String(limit.retryAfterSec) },
          }
        );
      }
    }

    // Skip Supabase SSR refresh on `/api/*` — every API route validates auth itself
    return NextResponse.next();
  }

  let response = NextResponse.next({
    request: { headers: request.headers },
  });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    return response;
  }

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value)
        );
        response = NextResponse.next({
          request: { headers: request.headers },
        });
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options)
        );
      },
    },
  });

  // Refresh session token if needed
  await supabase.auth.getUser();

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon\\.ico|robots\\.txt|sw\\.js|manifest\\.webmanifest|manifest-v2\\.json|\\.well-known/|icons/|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};

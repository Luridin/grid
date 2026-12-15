import { NextResponse } from "next/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function getAllowedOrigin(request: Request): string | null {
  const origin = request.headers.get("origin")?.trim();
  if (!origin) return null;

  const configured = process.env.WAITLIST_ALLOWED_ORIGINS?.trim();
  if (configured) {
    const allowed = configured
      .split(",")
      .map((s) => s.trim().replace(/\/$/, "").toLowerCase())
      .filter(Boolean);
    return allowed.includes(origin.replace(/\/$/, "").toLowerCase())
      ? origin
      : null;
  }

  // Default when WAITLIST_ALLOWED_ORIGINS is not set: allow any HTTPS site + localhost dev
  try {
    const u = new URL(origin);
    if (
      u.protocol === "https:" ||
      u.hostname === "localhost" ||
      u.hostname === "127.0.0.1"
    ) {
      return origin;
    }
  } catch {
    return null;
  }
  return null;
}

function corsHeaders(allowedOrigin: string | null): HeadersInit {
  const headers: Record<string, string> = {
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
  if (allowedOrigin) {
    headers["Access-Control-Allow-Origin"] = allowedOrigin;
  }
  return headers;
}

export async function OPTIONS(request: Request) {
  const allowedOrigin = getAllowedOrigin(request);
  return new NextResponse(null, {
    status: 204,
    headers: corsHeaders(allowedOrigin),
  });
}

export async function POST(request: Request) {
  const originHeader = request.headers.get("origin");
  const allowedOrigin = getAllowedOrigin(request);
  const headers = corsHeaders(allowedOrigin);

  if (originHeader && !allowedOrigin) {
    return NextResponse.json(
      { error: "Origin not allowed." },
      { status: 403, headers }
    );
  }

  let body: { email?: unknown; heardAbout?: unknown; website?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json(
      { error: "Invalid request payload." },
      { status: 400, headers }
    );
  }

  // Hidden honeypot field: silently succeed for bots without writing to DB
  if (typeof body.website === "string" && body.website.trim().length > 0) {
    return NextResponse.json({ ok: true }, { status: 200, headers });
  }

  const email =
    typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const heardAbout =
    typeof body.heardAbout === "string" ? body.heardAbout.trim() : "";

  if (!email || email.length > 254 || !EMAIL_RE.test(email)) {
    return NextResponse.json(
      { error: "Please enter a valid email address." },
      { status: 400, headers }
    );
  }

  if (heardAbout.length < 2 || heardAbout.length > 300) {
    return NextResponse.json(
      { error: "Please tell us briefly how you heard about GRID." },
      { status: 400, headers }
    );
  }

  const admin = createAdminSupabaseClient();
  const { error } = await admin.from("waitlist_requests").insert({
    email,
    heard_about: heardAbout,
    status: "pending",
  });

  if (error) {
    // 23505 = unique violation on lower(email): treat as already listed
    if (error.code === "23505") {
      return NextResponse.json(
        { ok: true, alreadyListed: true },
        { status: 200, headers }
      );
    }
    return NextResponse.json(
      { error: "Could not save your request right now. Please try again." },
      { status: 500, headers }
    );
  }

  return NextResponse.json({ ok: true }, { status: 201, headers });
}

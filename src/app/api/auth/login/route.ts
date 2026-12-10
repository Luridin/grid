import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getClientIp, verifyTurnstileToken } from "@/lib/human-guard";

export async function POST(request: Request) {
  let body: {
    email?: string;
    password?: string;
    turnstileToken?: string;
    website?: string;
  };
  try {
    body = (await request.json()) as {
      email?: string;
      password?: string;
      turnstileToken?: string;
      website?: string;
    };
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  // Honeypot trap for automated form-fillers / AI agents
  if (typeof body.website === "string" && body.website.trim().length > 0) {
    return NextResponse.json(
      { error: "Automated sign-in is not allowed." },
      { status: 403 }
    );
  }

  const humanCheck = await verifyTurnstileToken(
    body.turnstileToken,
    getClientIp(request.headers)
  );
  if (!humanCheck.ok) {
    return NextResponse.json(
      { error: humanCheck.error || "Human verification failed." },
      { status: 403 }
    );
  }

  const email = body.email?.trim().toLowerCase() ?? "";
  const password = body.password ?? "";

  if (!email || !password) {
    return NextResponse.json(
      { error: "Email and password are required." },
      { status: 400 }
    );
  }

  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  if (error || !data.user) {
    return NextResponse.json(
      { error: error?.message || "Invalid email or password." },
      { status: 401 }
    );
  }

  return NextResponse.json({ ok: true, userId: data.user.id });
}

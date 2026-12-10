import { NextResponse } from "next/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getClientIp, verifyTurnstileToken } from "@/lib/human-guard";

type RedeemBody = {
  code?: string;
  displayName?: string;
  handle?: string;
  email?: string;
  password?: string;
  timezone?: string;
  scheduledDays?: number[];
  turnstileToken?: string;
  website?: string;
};

function sanitizeHandle(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^@+/, "")
    .replace(/[^a-z0-9_]/g, "");
}

export async function POST(request: Request) {
  let body: RedeemBody;
  try {
    body = (await request.json()) as RedeemBody;
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  // Honeypot trap for automated form-fillers / AI agents
  if (typeof body.website === "string" && body.website.trim().length > 0) {
    return NextResponse.json(
      { error: "Automated signups are not allowed on Grid." },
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

  const code = body.code?.trim() ?? "";
  const displayName = body.displayName?.trim() ?? "";
  const email = body.email?.trim().toLowerCase() ?? "";
  const password = body.password ?? "";
  const timezone = body.timezone?.trim() || "Asia/Kolkata";
  const rawHandle = body.handle?.trim() || displayName;
  const handle = sanitizeHandle(rawHandle);
  const scheduledDays =
    Array.isArray(body.scheduledDays) && body.scheduledDays.length > 0
      ? Array.from(
          new Set(
            body.scheduledDays.filter(
              (d) => Number.isInteger(d) && d >= 0 && d <= 6
            )
          )
        ).sort()
      : [1, 3, 5];

  if (!code) {
    return NextResponse.json(
      { error: "A valid invitation code is required to join Grid." },
      { status: 400 }
    );
  }
  if (!displayName || displayName.length < 2) {
    return NextResponse.json(
      { error: "Please enter your name (at least 2 characters)." },
      { status: 400 }
    );
  }
  if (!handle || handle.length < 2) {
    return NextResponse.json(
      { error: "Please choose a valid handle (letters, numbers, underscore)." },
      { status: 400 }
    );
  }
  if (!email || !email.includes("@")) {
    return NextResponse.json(
      { error: "Please enter a valid email address." },
      { status: 400 }
    );
  }
  if (password.length < 8) {
    return NextResponse.json(
      { error: "Password must be at least 8 characters." },
      { status: 400 }
    );
  }

  const admin = createAdminSupabaseClient();

  // 1. Pre-check invite validity BEFORE creating an auth user
  const { data: invite, error: inviteLookupError } = await admin
    .from("invites")
    .select("id, status, redeemed_by, expires_at, circle_id")
    .eq("code", code)
    .maybeSingle();

  if (inviteLookupError || !invite) {
    return NextResponse.json(
      { error: "Invitation code not found." },
      { status: 404 }
    );
  }
  if (invite.status !== "reserved" || invite.redeemed_by !== null) {
    return NextResponse.json(
      { error: "This invitation has already been redeemed or revoked." },
      { status: 409 }
    );
  }
  if (invite.expires_at && new Date(invite.expires_at).getTime() < Date.now()) {
    return NextResponse.json(
      { error: "This invitation has expired." },
      { status: 410 }
    );
  }

  // Ensure handle is not taken before creating auth user
  const { data: existingHandle } = await admin
    .from("profiles")
    .select("id")
    .eq("handle", handle)
    .maybeSingle();

  if (existingHandle) {
    return NextResponse.json(
      { error: `Handle @${handle} is already taken. Try another.` },
      { status: 409 }
    );
  }

  // 2. Create auth user (auto-confirmed for smooth invite-only PWA pilot)
  const { data: created, error: createUserError } =
    await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { display_name: displayName, handle },
    });

  if (createUserError || !created.user) {
    return NextResponse.json(
      {
        error:
          createUserError?.message || "Could not create your account. Try again.",
      },
      { status: 400 }
    );
  }

  const newUserId = created.user.id;

  // 3. Atomically redeem invite (FOR UPDATE lock in Postgres)
  const { data: profile, error: redeemError } = await admin.rpc(
    "redeem_invite",
    {
      p_code: code,
      p_user_id: newUserId,
      p_display_name: displayName,
      p_handle: handle,
      p_timezone: timezone,
    }
  );

  if (redeemError) {
    // Roll back auth user so a race condition never creates an uninvited account
    await admin.auth.admin.deleteUser(newUserId);
    return NextResponse.json(
      { error: redeemError.message || "Invitation could not be redeemed." },
      { status: 409 }
    );
  }

  // 4. Create initial First Pilot commitment (Resistance Training)
  const { error: commitmentError } = await admin.from("commitments").insert({
    user_id: newUserId,
    activity_type: "resistance_training",
    scheduled_days: scheduledDays,
    active: true,
  });

  if (!commitmentError) {
    await admin.from("pilot_events").insert({
      user_id: newUserId,
      circle_id: invite.circle_id,
      event_name: "commitment_created",
      metadata: {
        activity_type: "resistance_training",
        scheduled_days: scheduledDays,
      },
    });
  }

  // 5. Sign the user in so session cookies are immediately set
  const supabase = await createServerSupabaseClient();
  const { error: signInError } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  if (signInError) {
    return NextResponse.json(
      {
        ok: true,
        profile,
        requiresLogin: true,
      },
      { status: 201 }
    );
  }

  return NextResponse.json({ ok: true, profile }, { status: 201 });
}

import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { isEmailConfigured, sendClubPassEmail } from "@/lib/email";

function isFounderEmail(email: string | undefined): boolean {
  const configured = process.env.FOUNDER_EMAIL?.trim().toLowerCase();
  if (!configured || !email) return false;
  return email.trim().toLowerCase() === configured;
}

async function requireFounder() {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!process.env.FOUNDER_EMAIL?.trim() || !isFounderEmail(user.email)) {
    return NextResponse.json(
      { error: "Forbidden — founder access only." },
      { status: 403 }
    );
  }
  return null;
}

export async function GET() {
  const denied = await requireFounder();
  if (denied) return denied;

  const admin = createAdminSupabaseClient();
  const { data, error } = await admin
    .from("waitlist_requests")
    .select(
      "id, email, heard_about, status, invite_id, invite_code, invited_at, created_at"
    )
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) {
    return NextResponse.json(
      { error: error.message || "Could not load waitlist requests." },
      { status: 500 }
    );
  }

  // Sort pending first, then invited, then archived (newest first within each)
  const order: Record<string, number> = { pending: 0, invited: 1, archived: 2 };
  const requests = (data ?? []).sort((a, b) => {
    const diff = (order[a.status] ?? 9) - (order[b.status] ?? 9);
    if (diff !== 0) return diff;
    return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
  });

  return NextResponse.json(
    { requests, emailConfigured: isEmailConfigured() },
    { headers: { "Cache-Control": "no-store, private" } }
  );
}

function getInviteUrl(request: Request, code: string): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/$/, "");
  const base = configured || new URL(request.url).origin;
  return `${base}/invite/${encodeURIComponent(code)}`;
}

/**
 * Approve a waitlist request (mints a single-use invite, marks row invited,
 * and emails the invite via Resend when RESEND_API_KEY is configured),
 * resend an existing invite email, or archive a request.
 */
export async function POST(request: Request) {
  const denied = await requireFounder();
  if (denied) return denied;

  let body: { id?: string; action?: string; circleId?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const id = body.id?.trim();
  const action =
    body.action === "archive"
      ? "archive"
      : body.action === "resend"
        ? "resend"
        : "invite";
  if (!id) {
    return NextResponse.json({ error: "Missing request id." }, { status: 400 });
  }

  const admin = createAdminSupabaseClient();

  if (action === "archive") {
    const { data: updated, error } = await admin
      .from("waitlist_requests")
      .update({ status: "archived" })
      .eq("id", id)
      .select(
        "id, email, heard_about, status, invite_id, invite_code, invited_at, created_at"
      )
      .single();

    if (error || !updated) {
      return NextResponse.json(
        { error: error?.message || "Could not archive request." },
        { status: 500 }
      );
    }
    return NextResponse.json({ ok: true, request: updated });
  }

  const { data: existing, error: fetchErr } = await admin
    .from("waitlist_requests")
    .select(
      "id, email, heard_about, status, invite_id, invite_code, invited_at, created_at"
    )
    .eq("id", id)
    .single();

  if (fetchErr || !existing) {
    return NextResponse.json(
      { error: "Waitlist request not found." },
      { status: 404 }
    );
  }

  if (action === "resend") {
    if (!existing.invite_code) {
      return NextResponse.json(
        { error: "No invite code exists yet for this request." },
        { status: 400 }
      );
    }
    const inviteUrl = getInviteUrl(request, existing.invite_code);
    const emailResult = await sendClubPassEmail({
      to: existing.email,
      inviteUrl,
      code: existing.invite_code,
    });
    if (!emailResult.sent) {
      return NextResponse.json(
        { error: emailResult.error || "Could not send email." },
        { status: 502 }
      );
    }
    return NextResponse.json({
      ok: true,
      request: existing,
      invite: { id: existing.invite_id, code: existing.invite_code },
      emailSent: true,
    });
  }

  // action === "invite"
  // Idempotent: if already minted, return existing code without minting a duplicate
  if (existing.invite_code) {
    return NextResponse.json({
      ok: true,
      request: existing,
      invite: { id: existing.invite_id, code: existing.invite_code },
      emailSent: false,
    });
  }

  let circleId = "circle_2";
  if (body.circleId && /^[a-z0-9_-]{2,32}$/i.test(body.circleId.trim())) {
    circleId = body.circleId.trim().toLowerCase();
  }

  const suffix = crypto.randomUUID().replace(/-/g, "").slice(0, 6).toUpperCase();
  const code = `GRID-${circleId.toUpperCase().replace(/[^A-Z0-9]/g, "")}-${suffix}`;

  const { data: invite, error: invErr } = await admin
    .from("invites")
    .insert({
      code,
      inviter_id: null,
      circle_id: circleId,
      status: "reserved",
      expires_at: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
    })
    .select("id, code, circle_id, expires_at")
    .single();

  if (invErr || !invite) {
    return NextResponse.json(
      { error: invErr?.message || "Could not mint invite code." },
      { status: 500 }
    );
  }

  const { data: updated, error: updErr } = await admin
    .from("waitlist_requests")
    .update({
      status: "invited",
      invite_id: invite.id,
      invite_code: invite.code,
      invited_at: new Date().toISOString(),
    })
    .eq("id", id)
    .select(
      "id, email, heard_about, status, invite_id, invite_code, invited_at, created_at"
    )
    .single();

  if (updErr || !updated) {
    return NextResponse.json(
      { error: updErr?.message || "Invite minted, but failed to update waitlist row." },
      { status: 500 }
    );
  }

  let emailSent = false;
  let emailError: string | undefined;
  if (isEmailConfigured()) {
    const inviteUrl = getInviteUrl(request, invite.code);
    const emailResult = await sendClubPassEmail({
      to: updated.email,
      inviteUrl,
      code: invite.code,
    });
    emailSent = emailResult.sent;
    emailError = emailResult.error;
  }

  return NextResponse.json(
    { ok: true, request: updated, invite, emailSent, emailError },
    { status: 201 }
  );
}

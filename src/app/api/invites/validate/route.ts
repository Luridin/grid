import { NextResponse } from "next/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const code = searchParams.get("code")?.trim();

  if (!code) {
    return NextResponse.json(
      { valid: false, error: "Invitation code is required." },
      { status: 400 }
    );
  }

  const admin = createAdminSupabaseClient();
  const { data: invite, error } = await admin
    .from("invites")
    .select("id, code, status, circle_id, expires_at, redeemed_by, inviter_id")
    .eq("code", code)
    .maybeSingle();

  if (error || !invite) {
    return NextResponse.json(
      { valid: false, error: "Invitation code not found." },
      { status: 404 }
    );
  }

  if (invite.status !== "reserved" || invite.redeemed_by !== null) {
    return NextResponse.json(
      { valid: false, error: "This invitation has already been used or revoked." },
      { status: 410 }
    );
  }

  if (invite.expires_at && new Date(invite.expires_at).getTime() < Date.now()) {
    return NextResponse.json(
      { valid: false, error: "This invitation has expired." },
      { status: 410 }
    );
  }

  let inviterName: string | null = null;
  if (invite.inviter_id) {
    const { data: inviter } = await admin
      .from("profiles")
      .select("display_name")
      .eq("id", invite.inviter_id)
      .maybeSingle();
    inviterName = inviter?.display_name ?? null;
  }

  return NextResponse.json({
    valid: true,
    code: invite.code,
    circleId: invite.circle_id,
    inviterName,
    expiresAt: invite.expires_at,
  });
}

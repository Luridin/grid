import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { isFounderEmail } from "@/lib/founder";

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ inviteId: string }> }
) {
  const { inviteId } = await context.params;
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Founder invites don't consume quota on creation, so revoke without incrementing free_invites_remaining
  if (isFounderEmail(user.email)) {
    const admin = createAdminSupabaseClient();
    const { data: updated, error } = await admin
      .from("invites")
      .update({ status: "revoked" })
      .eq("id", inviteId)
      .eq("inviter_id", user.id)
      .eq("status", "reserved")
      .select("id")
      .maybeSingle();

    if (error || !updated) {
      return NextResponse.json(
        { error: error?.message || "Invite could not be revoked." },
        { status: 400 }
      );
    }

    return NextResponse.json({ ok: true });
  }

  const { data: revoked, error } = await supabase.rpc("revoke_invite", {
    p_invite_id: inviteId,
  });

  if (error || !revoked) {
    return NextResponse.json(
      { error: error?.message || "Invite could not be revoked." },
      { status: 400 }
    );
  }

  return NextResponse.json({ ok: true });
}

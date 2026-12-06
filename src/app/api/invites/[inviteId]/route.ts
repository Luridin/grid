import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";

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

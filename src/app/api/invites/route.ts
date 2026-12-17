import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { isFounderEmail } from "@/lib/founder";

export async function POST() {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Strictly for the verified founder email: mint unlimited single-use invites
  // without checking or decrementing free_invites_remaining.
  if (isFounderEmail(user.email)) {
    const admin = createAdminSupabaseClient();
    const { data: profile } = await admin
      .from("profiles")
      .select("circle_id")
      .eq("id", user.id)
      .maybeSingle();

    const code = `GRID-${crypto
      .randomUUID()
      .replace(/-/g, "")
      .slice(0, 8)
      .toUpperCase()}`;

    const { data: invite, error } = await admin
      .from("invites")
      .insert({
        code,
        inviter_id: user.id,
        circle_id: profile?.circle_id ?? "circle_1",
        status: "reserved",
      })
      .select("*")
      .single();

    if (error || !invite) {
      return NextResponse.json(
        { error: error?.message || "Could not create founder invite." },
        { status: 500 }
      );
    }

    return NextResponse.json({ ok: true, invite }, { status: 201 });
  }

  // All other members use the atomic 50-invite quota RPC
  const { data: invite, error } = await supabase.rpc("reserve_invite");
  if (error || !invite) {
    return NextResponse.json(
      { error: error?.message || "Could not reserve an invite." },
      { status: 400 }
    );
  }

  return NextResponse.json({ ok: true, invite }, { status: 201 });
}

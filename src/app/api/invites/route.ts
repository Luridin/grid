import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function POST() {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data: invite, error } = await supabase.rpc("reserve_invite");
  if (error || !invite) {
    return NextResponse.json(
      { error: error?.message || "Could not reserve an invite." },
      { status: 400 }
    );
  }

  return NextResponse.json({ ok: true, invite }, { status: 201 });
}

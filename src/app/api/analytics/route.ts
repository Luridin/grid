import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { computeMemberAnalytics } from "@/lib/member-analytics";

export async function GET(request: Request) {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ authenticated: false }, { status: 200 });
  }

  const { searchParams } = new URL(request.url);
  const todayIso =
    searchParams.get("date") || new Date().toISOString().slice(0, 10);

  const { analytics } = await computeMemberAnalytics(
    supabase,
    user.id,
    todayIso
  );

  return NextResponse.json(
    {
      authenticated: true,
      ...analytics,
    },
    { headers: { "Cache-Control": "no-store, private" } }
  );
}

import { after, NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { sendNotificationAndPush } from "@/lib/notifications";

function orderedPair(a: string, b: string): [string, string] {
  return a < b ? [a, b] : [b, a];
}

/**
 * POST /api/connections/[friendId]/respond
 * Accepts or declines a pending friend introduction.
 * Connection activates (`status = 'accepted'`) only once BOTH sides accept.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ friendId: string }> }
) {
  const { friendId } = await context.params;
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let action: "accept" | "decline" = "accept";
  try {
    const body = (await request.json()) as { action?: string };
    if (body.action === "decline") action = "decline";
  } catch {
    // default accept
  }

  const [userA, userB] = orderedPair(user.id, friendId);
  const admin = createAdminSupabaseClient();

  const { data: conn } = await admin
    .from("connections")
    .select("id, user_a, user_b, status, accepted_by_a, accepted_by_b")
    .eq("user_a", userA)
    .eq("user_b", userB)
    .maybeSingle();

  if (!conn || conn.status !== "pending") {
    return NextResponse.json(
      { error: "Pending introduction not found." },
      { status: 404 }
    );
  }

  if (action === "decline") {
    await admin.from("connections").delete().eq("id", conn.id);
    return NextResponse.json({ ok: true, status: "declined" });
  }

  const isUserA = conn.user_a === user.id;
  const nextAcceptedA = isUserA ? true : Boolean(conn.accepted_by_a);
  const nextAcceptedB = !isUserA ? true : Boolean(conn.accepted_by_b);
  const bothAccepted = nextAcceptedA && nextAcceptedB;

  const { error } = await admin
    .from("connections")
    .update({
      accepted_by_a: nextAcceptedA,
      accepted_by_b: nextAcceptedB,
      status: bothAccepted ? "accepted" : "pending",
      updated_at: new Date().toISOString(),
    })
    .eq("id", conn.id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  if (bothAccepted) {
    const { data: me } = await admin
      .from("profiles")
      .select("display_name")
      .eq("id", user.id)
      .maybeSingle();

    after(async () => {
      try {
        await sendNotificationAndPush({
          recipientId: friendId,
          actorId: user.id,
          kind: "intro_accepted",
          connectionId: conn.id,
          pushTitle: "New friend on Grid",
          preview: `accepted your introduction — you're now connected`,
          pushUrl: "/account?tab=circle",
        });
      } catch {
        // Non-critical
      }
    });

    return NextResponse.json({
      ok: true,
      status: "accepted",
      actorName: me?.display_name,
    });
  }

  return NextResponse.json({
    ok: true,
    status: "waiting_other",
  });
}

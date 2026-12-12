import { after, NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { sendNotificationAndPush } from "@/lib/notifications";

function orderedPair(a: string, b: string): [string, string] {
  return a < b ? [a, b] : [b, a];
}

/**
 * Friend Introduction (Spec §2):
 * Connects two existing Grid members without spending an invite.
 * Requires the introducer to be actively connected to BOTH people,
 * and requires BOTH recipients to accept before the connection activates.
 */
export async function POST(request: Request) {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: { friendAId?: string; friendBId?: string };
  try {
    body = (await request.json()) as { friendAId?: string; friendBId?: string };
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  const friendAId = body.friendAId?.trim() ?? "";
  const friendBId = body.friendBId?.trim() ?? "";

  if (!friendAId || !friendBId || friendAId === friendBId) {
    return NextResponse.json(
      { error: "Select two different friends to introduce." },
      { status: 400 }
    );
  }

  if (friendAId === user.id || friendBId === user.id) {
    return NextResponse.json(
      { error: "Choose two of your friends to introduce to each other." },
      { status: 400 }
    );
  }

  const admin = createAdminSupabaseClient();

  const [pairIntroA, pairIntroB, pairAB] = [
    orderedPair(user.id, friendAId),
    orderedPair(user.id, friendBId),
    orderedPair(friendAId, friendBId),
  ];

  const [
    { data: connA },
    { data: connB },
    { data: existingAB },
    { data: profiles },
  ] = await Promise.all([
    admin
      .from("connections")
      .select("status")
      .eq("user_a", pairIntroA[0])
      .eq("user_b", pairIntroA[1])
      .maybeSingle(),
    admin
      .from("connections")
      .select("status")
      .eq("user_a", pairIntroB[0])
      .eq("user_b", pairIntroB[1])
      .maybeSingle(),
    admin
      .from("connections")
      .select("id, status")
      .eq("user_a", pairAB[0])
      .eq("user_b", pairAB[1])
      .maybeSingle(),
    admin
      .from("profiles")
      .select("id, display_name")
      .in("id", [user.id, friendAId, friendBId]),
  ]);

  if (connA?.status !== "accepted" || connB?.status !== "accepted") {
    return NextResponse.json(
      { error: "You must be connected to both people to introduce them." },
      { status: 403 }
    );
  }

  if (existingAB) {
    if (existingAB.status === "accepted") {
      return NextResponse.json(
        { error: "They are already connected on Grid." },
        { status: 409 }
      );
    }
    if (existingAB.status === "blocked") {
      return NextResponse.json(
        { error: "This introduction cannot be sent." },
        { status: 403 }
      );
    }
    return NextResponse.json(
      { error: "An introduction between them is already pending." },
      { status: 409 }
    );
  }

  const { data: created, error } = await admin
    .from("connections")
    .insert({
      user_a: pairAB[0],
      user_b: pairAB[1],
      requested_by: user.id,
      introduced_by: user.id,
      status: "pending",
      accepted_by_a: false,
      accepted_by_b: false,
    })
    .select("id")
    .single();

  if (error || !created) {
    return NextResponse.json(
      { error: error?.message || "Could not create introduction." },
      { status: 500 }
    );
  }

  const nameMap = new Map(
    (profiles ?? []).map((p) => [p.id, p.display_name])
  );
  const introducerName = nameMap.get(user.id) ?? "A friend";
  const nameA = nameMap.get(friendAId) ?? "a friend";
  const nameB = nameMap.get(friendBId) ?? "a friend";

  after(async () => {
    try {
      await Promise.all([
        sendNotificationAndPush({
          recipientId: friendAId,
          actorId: user.id,
          kind: "intro_request",
          connectionId: created.id,
          pushTitle: "New Grid introduction",
          preview: `introduced you to ${nameB}`,
          pushUrl: "/account?tab=circle",
        }),
        sendNotificationAndPush({
          recipientId: friendBId,
          actorId: user.id,
          kind: "intro_request",
          connectionId: created.id,
          pushTitle: "New Grid introduction",
          preview: `introduced you to ${nameA}`,
          pushUrl: "/account?tab=circle",
        }),
      ]);
    } catch {
      // Non-critical
    }
  });

  return NextResponse.json(
    {
      ok: true,
      connectionId: created.id,
      message: `Introduced ${nameA} and ${nameB}. Both must accept to connect.`,
      introducerName,
    },
    { status: 201 }
  );
}

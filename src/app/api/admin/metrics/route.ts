import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

function isFounderEmail(email: string | undefined): boolean {
  const configured = process.env.FOUNDER_EMAIL?.trim().toLowerCase();
  if (!configured || !email) return false;
  return email.trim().toLowerCase() === configured;
}

type CircleSummary = {
  circleId: string;
  memberCount: number;
  activatedWithin7d: number;
  activationRate: number;
  week4DistinctActiveMembers: number;
  week4ThresholdMet: boolean;
  totalDistinctActiveMembers: number;
  answeredCheckins: number;
  resumedAfterSupport: number;
  expiredTrials: number;
  monthlyConversions: number;
  annualConversions: number;
  monthlyConversionRate: number;
  annualConversionRate: number;
  monthlyRenewalsDue: number;
  monthlyRenewalsSucceeded: number;
  firstMonthlyRenewalRate: number;
};

export async function GET() {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!process.env.FOUNDER_EMAIL?.trim()) {
    return NextResponse.json(
      {
        error:
          "Set FOUNDER_EMAIL=your@email.com in .env.local (and Vercel Environment Variables) to unlock the founder pilot metrics view.",
      },
      { status: 403 }
    );
  }

  if (!isFounderEmail(user.email)) {
    return NextResponse.json(
      { error: "Forbidden — founder access only." },
      { status: 403 }
    );
  }

  const admin = createAdminSupabaseClient();

  const [
    { data: profiles },
    { data: events },
    { data: posts },
    { data: responses },
    { data: logs },
  ] = await Promise.all([
    admin
      .from("profiles")
      .select(
        "id, display_name, handle, circle_id, created_at, trial_ends_at, subscription_status, plan_tier"
      ),
    admin
      .from("pilot_events")
      .select("user_id, circle_id, event_name, metadata, created_at"),
    admin
      .from("posts")
      .select("id, author_id, kind, created_at")
      .is("deleted_at", null),
    admin
      .from("post_responses")
      .select("id, post_id, author_id, created_at"),
    admin
      .from("activity_logs")
      .select("user_id, status, logged_at")
      .in("status", ["completed", "recovered"]),
  ]);

  const allProfiles = profiles ?? [];
  const allEvents = events ?? [];
  const allPosts = posts ?? [];
  const allResponses = responses ?? [];
  const allLogs = logs ?? [];

  const nowMs = Date.now();
  const DAY_MS = 24 * 60 * 60 * 1000;

  const postById = new Map(allPosts.map((p) => [p.id, p]));
  const logsByUser = new Map<string, number[]>();
  for (const log of allLogs) {
    const ts = new Date(log.logged_at).getTime();
    const list = logsByUser.get(log.user_id) ?? [];
    list.push(ts);
    logsByUser.set(log.user_id, list);
  }

  const circlesMap = new Map<string, typeof allProfiles>();
  for (const p of allProfiles) {
    const cid = p.circle_id || "circle_1";
    const list = circlesMap.get(cid) ?? [];
    list.push(p);
    circlesMap.set(cid, list);
  }

  const circles: CircleSummary[] = [];

  for (const [circleId, members] of Array.from(circlesMap.entries()).sort(
    ([a], [b]) => a.localeCompare(b)
  )) {
    const memberIds = new Set(members.map((m) => m.id));
    const circleEvents = allEvents.filter(
      (e) => e.circle_id === circleId || memberIds.has(e.user_id)
    );

    // 1. Individual activation (within 7 days of joining)
    let activatedWithin7d = 0;
    for (const m of members) {
      const joinedMs = new Date(m.created_at).getTime();
      const cutoffMs = joinedMs + 7 * DAY_MS;
      const activated = circleEvents.some(
        (e) =>
          e.user_id === m.id &&
          (e.event_name === "commitment_created" ||
            e.event_name === "post_published" ||
            e.event_name === "activity_logged") &&
          new Date(e.created_at).getTime() <= cutoffMs
      );
      if (activated) activatedWithin7d += 1;
    }

    // 2. Circle activity in Week 4 (days 21..28 from earliest member join)
    const circleStartMs = members.reduce(
      (min, m) => Math.min(min, new Date(m.created_at).getTime()),
      Infinity
    );
    const week4Start = circleStartMs + 21 * DAY_MS;
    const week4End = circleStartMs + 28 * DAY_MS;

    const week4Active = new Set<string>();
    const totalActive = new Set<string>();
    for (const e of circleEvents) {
      if (
        e.event_name === "post_published" ||
        e.event_name === "activity_logged" ||
        e.event_name === "post_responded"
      ) {
        totalActive.add(e.user_id);
        const ts = new Date(e.created_at).getTime();
        if (ts >= week4Start && ts <= week4End) {
          week4Active.add(e.user_id);
        }
      }
    }

    // 3. Friend support: check-ins/posts answered by another member & whether author logged next session
    const answeredPostIds = new Map<string, number>();
    for (const r of allResponses) {
      const parent = postById.get(r.post_id);
      if (!parent || !memberIds.has(parent.author_id)) continue;
      if (r.author_id === parent.author_id) continue; // must be answered by ANOTHER member
      const respTs = new Date(r.created_at).getTime();
      const existingEarliest = answeredPostIds.get(parent.id);
      if (!existingEarliest || respTs < existingEarliest) {
        answeredPostIds.set(parent.id, respTs);
      }
    }

    let resumedAfterSupport = 0;
    for (const [postId, earliestRespTs] of answeredPostIds.entries()) {
      const parent = postById.get(postId);
      if (!parent) continue;
      const authorLogTimes = logsByUser.get(parent.author_id) ?? [];
      if (authorLogTimes.some((t) => t > earliestRespTs)) {
        resumedAfterSupport += 1;
      }
    }

    // 4. Trial conversion (monthly & annual separately)
    const expiredTrials = members.filter(
      (m) => new Date(m.trial_ends_at).getTime() <= nowMs
    ).length;

    const monthlySubs = members.filter(
      (m) =>
        m.plan_tier === "monthly" &&
        (m.subscription_status === "active" ||
          m.subscription_status === "canceled")
    );
    const annualSubs = members.filter(
      (m) =>
        m.plan_tier === "annual" &&
        (m.subscription_status === "active" ||
          m.subscription_status === "canceled")
    );

    const monthlyConversions = monthlySubs.length;
    const annualConversions = annualSubs.length;

    // 5. First monthly renewal
    const monthlyRenewalsDue = monthlySubs.filter(
      (m) => new Date(m.trial_ends_at).getTime() + 30 * DAY_MS <= nowMs
    ).length;

    const renewedUserIds = new Set(
      circleEvents
        .filter((e) => e.event_name === "subscription_renewed")
        .map((e) => e.user_id)
    );
    const monthlyRenewalsSucceeded = monthlySubs.filter((m) =>
      renewedUserIds.has(m.id)
    ).length;

    circles.push({
      circleId,
      memberCount: members.length,
      activatedWithin7d,
      activationRate:
        members.length > 0 ? activatedWithin7d / members.length : 0,
      week4DistinctActiveMembers: week4Active.size,
      week4ThresholdMet: week4Active.size >= 2,
      totalDistinctActiveMembers: totalActive.size,
      answeredCheckins: answeredPostIds.size,
      resumedAfterSupport,
      expiredTrials,
      monthlyConversions,
      annualConversions,
      monthlyConversionRate:
        expiredTrials > 0 ? monthlyConversions / expiredTrials : 0,
      annualConversionRate:
        expiredTrials > 0 ? annualConversions / expiredTrials : 0,
      monthlyRenewalsDue,
      monthlyRenewalsSucceeded,
      firstMonthlyRenewalRate:
        monthlyRenewalsDue > 0
          ? monthlyRenewalsSucceeded / monthlyRenewalsDue
          : 0,
    });
  }

  return NextResponse.json(
    {
      generatedAt: new Date().toISOString(),
      totalMembers: allProfiles.length,
      circles,
    },
    { headers: { "Cache-Control": "no-store, private" } }
  );
}

/**
 * Founder-only helper to mint a root invite for a specific pilot cohort (e.g. circle_2).
 */
export async function POST(request: Request) {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user || !isFounderEmail(user.email)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let circleId = "circle_2";
  try {
    const body = (await request.json()) as { circleId?: string };
    if (body.circleId && /^[a-z0-9_-]{2,32}$/i.test(body.circleId.trim())) {
      circleId = body.circleId.trim().toLowerCase();
    }
  } catch {
    // default circle_2
  }

  const admin = createAdminSupabaseClient();
  const suffix = crypto.randomUUID().replace(/-/g, "").slice(0, 6).toUpperCase();
  const code = `GRID-${circleId.toUpperCase().replace(/[^A-Z0-9]/g, "")}-${suffix}`;

  const { data: invite, error } = await admin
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

  if (error || !invite) {
    return NextResponse.json(
      { error: error?.message || "Could not mint cohort invite." },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true, invite }, { status: 201 });
}

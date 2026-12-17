"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  Archive,
  ArrowLeft,
  BarChart3,
  Check,
  Copy,
  Loader2,
  Mail,
  Send,
  ShieldAlert,
  TicketPlus,
  Users,
} from "lucide-react";
import { buildInviteUrl } from "@/lib/app-url";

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

type MetricsPayload = {
  generatedAt: string;
  totalMembers: number;
  circles: CircleSummary[];
};

type WaitlistRequest = {
  id: string;
  email: string;
  heard_about: string;
  status: "pending" | "invited" | "archived";
  invite_id: string | null;
  invite_code: string | null;
  invited_at: string | null;
  created_at: string;
};

function pct(value: number) {
  return `${Math.round(value * 100)}%`;
}

function buildInviteMailto(email: string, inviteUrl: string) {
  const subject = encodeURIComponent("Your GRID Club Pass");
  const body = encodeURIComponent(
    `Hey,\n\nYour single-use GRID Club Pass is ready:\n${inviteUrl}\n\nSee you on the grid.`
  );
  return `mailto:${encodeURIComponent(email)}?subject=${subject}&body=${body}`;
}

export default function FounderMetricsPage() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<MetricsPayload | null>(null);
  const [minting, setMinting] = useState(false);
  const [mintedCode, setMintedCode] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [waitlist, setWaitlist] = useState<WaitlistRequest[]>([]);
  const [emailConfigured, setEmailConfigured] = useState(false);
  const [waitlistError, setWaitlistError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedWaitlistId, setCopiedWaitlistId] = useState<string | null>(null);
  const [emailFeedback, setEmailFeedback] = useState<
    Record<string, { ok: boolean; text: string }>
  >({});

  useEffect(() => {
    let active = true;
    Promise.all([
      fetch("/api/admin/metrics", { cache: "no-store" }),
      fetch("/api/admin/waitlist", { cache: "no-store" }),
    ])
      .then(async ([metricsRes, waitlistRes]) => {
        const metricsJson = (await metricsRes.json()) as MetricsPayload & {
          error?: string;
        };
        if (!active) return;
        if (!metricsRes.ok) {
          setError(metricsJson.error || "Could not load founder metrics.");
          setData(null);
          return;
        }
        setError(null);
        setData(metricsJson);

        try {
          const wlJson = (await waitlistRes.json()) as {
            requests?: WaitlistRequest[];
            emailConfigured?: boolean;
            error?: string;
          };
          if (!active) return;
          if (!waitlistRes.ok) {
            setWaitlistError(wlJson.error || "Could not load waitlist.");
          } else {
            setWaitlist(wlJson.requests ?? []);
            setEmailConfigured(Boolean(wlJson.emailConfigured));
            setWaitlistError(null);
          }
        } catch {
          if (active) setWaitlistError("Could not parse waitlist response.");
        }
      })
      .catch(() => {
        if (!active) return;
        setError("Network error while loading pilot metrics.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function copyWaitlistInvite(reqId: string, code: string) {
    const url = buildInviteUrl(
      code,
      typeof window !== "undefined" ? window.location.origin : null
    );
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      // ignore clipboard denial
    }
    setCopiedWaitlistId(reqId);
    setTimeout(() => {
      setCopiedWaitlistId((cur) => (cur === reqId ? null : cur));
    }, 2200);
  }

  async function approveWaitlistRequest(req: WaitlistRequest) {
    setBusyId(req.id);
    try {
      const res = await fetch("/api/admin/waitlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: req.id, action: "invite" }),
      });
      const json = (await res.json()) as {
        request?: WaitlistRequest;
        invite?: { code: string };
        emailSent?: boolean;
        emailError?: string;
        error?: string;
      };
      if (res.ok && json.request) {
        setWaitlist((prev) =>
          prev.map((item) => (item.id === req.id ? json.request! : item))
        );
        const code = json.invite?.code || json.request.invite_code;
        if (code) {
          await copyWaitlistInvite(req.id, code);
        }
        if (json.emailSent) {
          setEmailFeedback((prev) => ({
            ...prev,
            [req.id]: { ok: true, text: `Invite emailed to ${req.email}` },
          }));
        } else if (json.emailError) {
          setEmailFeedback((prev) => ({
            ...prev,
            [req.id]: {
              ok: false,
              text: `Invite created (link copied), but email failed: ${json.emailError}`,
            },
          }));
        }
      } else {
        setWaitlistError(json.error || "Could not generate invite.");
      }
    } finally {
      setBusyId(null);
    }
  }

  async function resendWaitlistEmail(req: WaitlistRequest) {
    setBusyId(req.id);
    try {
      const res = await fetch("/api/admin/waitlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: req.id, action: "resend" }),
      });
      const json = (await res.json()) as { emailSent?: boolean; error?: string };
      if (res.ok && json.emailSent) {
        setEmailFeedback((prev) => ({
          ...prev,
          [req.id]: { ok: true, text: `Invite re-sent to ${req.email}` },
        }));
      } else {
        setEmailFeedback((prev) => ({
          ...prev,
          [req.id]: {
            ok: false,
            text: json.error || "Could not resend invite email.",
          },
        }));
      }
    } finally {
      setBusyId(null);
    }
  }

  async function archiveWaitlistRequest(reqId: string) {
    setBusyId(reqId);
    try {
      const res = await fetch("/api/admin/waitlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: reqId, action: "archive" }),
      });
      const json = (await res.json()) as { request?: WaitlistRequest };
      if (res.ok && json.request) {
        setWaitlist((prev) =>
          prev.map((item) => (item.id === reqId ? json.request! : item))
        );
      }
    } finally {
      setBusyId(null);
    }
  }

  async function mintCircle2Invite() {
    setMinting(true);
    try {
      const res = await fetch("/api/admin/metrics", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ circleId: "circle_2" }),
      });
      const json = (await res.json()) as {
        invite?: { code: string };
        error?: string;
      };
      if (res.ok && json.invite?.code) {
        setMintedCode(json.invite.code);
      }
    } finally {
      setMinting(false);
    }
  }

  async function copyInviteUrl() {
    if (!mintedCode) return;
    const url = buildInviteUrl(
      mintedCode,
      typeof window !== "undefined" ? window.location.origin : null
    );
    try {
      await navigator.clipboard.writeText(url);
    } finally {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  }

  return (
    <div className="flex flex-col">
      <header className="sticky top-0 z-30 bg-background/90 backdrop-blur-md border-b border-border px-5 pt-safe pb-3 space-y-1">
        <Link
          href="/account"
          className="inline-flex items-center gap-1 text-xs text-muted hover:text-foreground"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Account
        </Link>
        <div className="flex items-center justify-between">
          <h1 className="text-lg font-semibold tracking-tight inline-flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-accent" />
            Pilot Metrics
          </h1>
          <span className="font-mono text-[11px] bg-surface-muted px-2 py-0.5 rounded-full text-muted">
            Founder only
          </span>
        </div>
      </header>

      <div className="px-4 py-4 space-y-4">
        {loading && (
          <div className="flex items-center justify-center py-16 text-xs text-muted gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-accent" />
            Computing cohort KPIs...
          </div>
        )}

        {!loading && error && (
          <div className="bg-surface border border-border rounded-2xl p-5 space-y-2.5">
            <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <ShieldAlert className="w-4 h-4 text-warn" />
              Founder access required
            </div>
            <p className="text-xs text-muted leading-relaxed">{error}</p>
          </div>
        )}

        {!loading && data && (
          <>
            <section className="bg-surface border border-border rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs text-muted">Total pilot members</p>
                  <p className="text-2xl font-semibold font-mono">
                    {data.totalMembers}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={minting}
                  onClick={() => void mintCircle2Invite()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-foreground text-background text-xs font-medium px-3 py-2 disabled:opacity-50"
                >
                  {minting ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <TicketPlus className="w-3.5 h-3.5" />
                  )}
                  Seed Circle 2
                </button>
              </div>

              {mintedCode && (
                <div className="flex items-center justify-between gap-2 bg-accent-soft border border-accent/30 rounded-xl px-3 py-2">
                  <span className="font-mono text-xs text-accent truncate">
                    {mintedCode}
                  </span>
                  <button
                    type="button"
                    onClick={() => void copyInviteUrl()}
                    className="inline-flex items-center gap-1 text-[11px] font-medium bg-surface border border-border px-2 py-1 rounded-lg shrink-0"
                  >
                    {copied ? (
                      <>
                        <Check className="w-3 h-3 text-accent" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        Copy link
                      </>
                    )}
                  </button>
                </div>
              )}
            </section>

            {/* Waitlist Requests */}
            <section className="bg-surface border border-border rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between border-b border-border pb-2.5">
                <h2 className="text-sm font-semibold inline-flex items-center gap-2">
                  <Users className="w-4 h-4 text-accent" />
                  Waitlist Requests
                </h2>
                <span className="font-mono text-[11px] bg-surface-muted px-2 py-0.5 rounded-full text-muted">
                  {waitlist.filter((r) => r.status === "pending").length} pending
                </span>
              </div>

              {waitlistError && (
                <p className="text-xs text-warn bg-background border border-border rounded-xl p-3">
                  {waitlistError}
                </p>
              )}

              {!waitlistError &&
              waitlist.filter((r) => r.status !== "archived").length === 0 ? (
                <p className="text-xs text-muted py-3 text-center">
                  No waitlist requests yet. Signups from the GRID website will
                  appear here.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {waitlist
                    .filter((r) => r.status !== "archived")
                    .map((req) => {
                      const isBusy = busyId === req.id;
                      const isCopied = copiedWaitlistId === req.id;
                      const inviteUrl = req.invite_code
                        ? buildInviteUrl(
                            req.invite_code,
                            typeof window !== "undefined"
                              ? window.location.origin
                              : null
                          )
                        : null;

                      return (
                        <div
                          key={req.id}
                          className="bg-background border border-border rounded-xl p-3 space-y-2"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-foreground truncate">
                                {req.email}
                              </p>
                              <p className="text-[11px] text-muted mt-0.5 break-words">
                                {req.heard_about}
                              </p>
                            </div>
                            <span
                              className={`font-mono text-[10px] px-2 py-0.5 rounded-full shrink-0 uppercase ${
                                req.status === "invited"
                                  ? "bg-accent-soft text-accent"
                                  : "bg-surface-muted text-muted"
                              }`}
                            >
                              {req.status}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            {req.status === "pending" ? (
                              <>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() =>
                                    void approveWaitlistRequest(req)
                                  }
                                  className="inline-flex items-center gap-1.5 rounded-lg bg-foreground text-background text-[11px] font-medium px-2.5 py-1.5 disabled:opacity-50"
                                >
                                  {isBusy ? (
                                    <Loader2 className="w-3 h-3 animate-spin" />
                                  ) : emailConfigured ? (
                                    <Send className="w-3 h-3" />
                                  ) : (
                                    <TicketPlus className="w-3 h-3" />
                                  )}
                                  {emailConfigured
                                    ? "Approve & Send Email"
                                    : "Generate Invite & Copy"}
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() =>
                                    void archiveWaitlistRequest(req.id)
                                  }
                                  className="inline-flex items-center gap-1 rounded-lg bg-surface border border-border text-[11px] text-muted hover:text-foreground px-2 py-1.5 disabled:opacity-50"
                                >
                                  <Archive className="w-3 h-3" />
                                  Archive
                                </button>
                              </>
                            ) : (
                              <>
                                {req.invite_code && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void copyWaitlistInvite(
                                        req.id,
                                        req.invite_code!
                                      )
                                    }
                                    className="inline-flex items-center gap-1 rounded-lg bg-surface border border-border text-[11px] font-medium px-2.5 py-1.5"
                                  >
                                    {isCopied ? (
                                      <>
                                        <Check className="w-3 h-3 text-accent" />
                                        Copied link
                                      </>
                                    ) : (
                                      <>
                                        <Copy className="w-3 h-3" />
                                        Copy link
                                      </>
                                    )}
                                  </button>
                                )}
                                {emailConfigured ? (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() =>
                                      void resendWaitlistEmail(req)
                                    }
                                    className="inline-flex items-center gap-1 rounded-lg bg-accent-soft border border-accent/30 text-accent text-[11px] font-medium px-2.5 py-1.5 disabled:opacity-50"
                                  >
                                    {isBusy ? (
                                      <Loader2 className="w-3 h-3 animate-spin" />
                                    ) : (
                                      <Send className="w-3 h-3" />
                                    )}
                                    Resend email
                                  </button>
                                ) : (
                                  inviteUrl && (
                                    <a
                                      href={buildInviteMailto(
                                        req.email,
                                        inviteUrl
                                      )}
                                      className="inline-flex items-center gap-1 rounded-lg bg-accent-soft border border-accent/30 text-accent text-[11px] font-medium px-2.5 py-1.5"
                                    >
                                      <Mail className="w-3 h-3" />
                                      Email invite
                                    </a>
                                  )
                                )}
                              </>
                            )}
                          </div>

                          {emailFeedback[req.id] && (
                            <p
                              className={`text-[11px] pt-0.5 ${
                                emailFeedback[req.id].ok
                                  ? "text-accent"
                                  : "text-warn"
                              }`}
                            >
                              {emailFeedback[req.id].text}
                            </p>
                          )}
                        </div>
                      );
                    })}
                </div>
              )}
            </section>

            {data.circles.length === 0 ? (
              <p className="text-xs text-muted text-center py-6">
                No pilot circles yet.
              </p>
            ) : (
              data.circles.map((c) => (
                <section
                  key={c.circleId}
                  className="bg-surface border border-border rounded-2xl p-4 space-y-3"
                >
                  <div className="flex items-center justify-between border-b border-border pb-2.5">
                    <h2 className="text-sm font-semibold uppercase tracking-wide font-mono">
                      {c.circleId}
                    </h2>
                    <span className="text-xs text-muted">
                      {c.memberCount} member{c.memberCount === 1 ? "" : "s"}
                    </span>
                  </div>

                  <dl className="grid grid-cols-2 gap-2.5 text-xs">
                    <div className="bg-background border border-border rounded-xl p-3">
                      <dt className="text-muted text-[11px]">
                        1. 7-day activation
                      </dt>
                      <dd className="font-mono text-base font-semibold mt-0.5">
                        {pct(c.activationRate)}
                      </dd>
                      <p className="text-[11px] text-muted">
                        {c.activatedWithin7d} / {c.memberCount} members
                      </p>
                    </div>

                    <div className="bg-background border border-border rounded-xl p-3">
                      <dt className="text-muted text-[11px]">
                        2. Week-4 activity
                      </dt>
                      <dd className="font-mono text-base font-semibold mt-0.5">
                        {c.week4DistinctActiveMembers} active
                      </dd>
                      <p className="text-[11px] text-muted">
                        {c.week4ThresholdMet
                          ? "Meets ≥2 target"
                          : `${c.totalDistinctActiveMembers} active overall`}
                      </p>
                    </div>

                    <div className="col-span-2 bg-background border border-border rounded-xl p-3 flex items-center justify-between">
                      <div>
                        <dt className="text-muted text-[11px]">
                          3. Friend support
                        </dt>
                        <p className="text-[11px] text-muted">
                          {c.resumedAfterSupport} resumed next log after a
                          friend replied
                        </p>
                      </div>
                      <dd className="font-mono text-base font-semibold">
                        {c.answeredCheckins} answered
                      </dd>
                    </div>
                  </dl>
                </section>
              ))
            )}
          </>
        )}
      </div>
    </div>
  );
}

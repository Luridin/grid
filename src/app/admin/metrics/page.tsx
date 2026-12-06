"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  ArrowLeft,
  BarChart3,
  Check,
  Copy,
  Loader2,
  ShieldAlert,
  TicketPlus,
} from "lucide-react";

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

function pct(value: number) {
  return `${Math.round(value * 100)}%`;
}

export default function FounderMetricsPage() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<MetricsPayload | null>(null);
  const [minting, setMinting] = useState(false);
  const [mintedCode, setMintedCode] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    fetch("/api/admin/metrics", { cache: "no-store" })
      .then(async (res) => {
        const json = (await res.json()) as MetricsPayload & { error?: string };
        if (!active) return;
        if (!res.ok) {
          setError(json.error || "Could not load founder metrics.");
          setData(null);
        } else {
          setError(null);
          setData(json);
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
    const url = `${window.location.origin}/invite/${mintedCode}`;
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

                    <div className="bg-background border border-border rounded-xl p-3">
                      <dt className="text-muted text-[11px]">
                        3. Friend support
                      </dt>
                      <dd className="font-mono text-base font-semibold mt-0.5">
                        {c.answeredCheckins} answered
                      </dd>
                      <p className="text-[11px] text-muted">
                        {c.resumedAfterSupport} resumed next log
                      </p>
                    </div>

                    <div className="bg-background border border-border rounded-xl p-3">
                      <dt className="text-muted text-[11px]">
                        4. Trial conversion
                      </dt>
                      <dd className="font-mono text-sm font-semibold mt-1">
                        Mo {pct(c.monthlyConversionRate)} · Yr{" "}
                        {pct(c.annualConversionRate)}
                      </dd>
                      <p className="text-[11px] text-muted">
                        {c.expiredTrials} expired trials
                      </p>
                    </div>

                    <div className="col-span-2 bg-background border border-border rounded-xl p-3 flex items-center justify-between">
                      <div>
                        <dt className="text-muted text-[11px]">
                          5. First monthly renewal
                        </dt>
                        <p className="text-[11px] text-muted">
                          {c.monthlyRenewalsSucceeded} / {c.monthlyRenewalsDue}{" "}
                          due renewals paid
                        </p>
                      </div>
                      <dd className="font-mono text-base font-semibold">
                        {pct(c.firstMonthlyRenewalRate)}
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

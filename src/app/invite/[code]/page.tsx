"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Suspense, use, useEffect, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Loader2,
  Lock,
  ShieldCheck,
} from "lucide-react";
import { clearClientCache } from "@/lib/client-cache";
import { resetPrewarmFlag } from "@/lib/prefetch";
import { AnimatedGridLogo, GridLogo } from "@/components/GridLogo";
import {
  isAutomatedBrowser,
  isTurnstileEnabled,
  TurnstileWidget,
} from "@/components/TurnstileWidget";

const DAYS = [
  { label: "Mon", value: 1 },
  { label: "Tue", value: 2 },
  { label: "Wed", value: 3 },
  { label: "Thu", value: 4 },
  { label: "Fri", value: 5 },
  { label: "Sat", value: 6 },
  { label: "Sun", value: 0 },
];

type InviteValidation =
  | { state: "loading" }
  | { state: "invalid"; error: string }
  | {
      state: "valid";
      code: string;
      circleId: string;
      inviterName: string | null;
    };

function InviteJoinContent({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = use(params);
  const decodedCode = decodeURIComponent(code).trim();
  const router = useRouter();

  const [validation, setValidation] = useState<InviteValidation>({
    state: "loading",
  });
  const [selectedDays, setSelectedDays] = useState<number[]>([1, 3, 5]);
  const [displayName, setDisplayName] = useState("");
  const [handle, setHandle] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [website, setWebsite] = useState("");
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [turnstileReset, setTurnstileReset] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const requireTurnstile = isTurnstileEnabled();

  useEffect(() => {
    let active = true;
    fetch(`/api/invites/validate?code=${encodeURIComponent(decodedCode)}`)
      .then(async (res) => {
        const data = (await res.json()) as {
          valid?: boolean;
          code?: string;
          circleId?: string;
          inviterName?: string | null;
          error?: string;
        };
        if (!active) return;
        if (!res.ok || !data.valid) {
          setValidation({
            state: "invalid",
            error: data.error || "This invitation is not valid.",
          });
          return;
        }
        setValidation({
          state: "valid",
          code: data.code || decodedCode,
          circleId: data.circleId || "circle_1",
          inviterName: data.inviterName ?? null,
        });
      })
      .catch(() => {
        if (!active) return;
        setValidation({
          state: "invalid",
          error: "Could not verify invitation right now. Please try again.",
        });
      });

    return () => {
      active = false;
    };
  }, [decodedCode]);

  function toggleDay(dayVal: number) {
    setSelectedDays((prev) =>
      prev.includes(dayVal)
        ? prev.filter((d) => d !== dayVal)
        : [...prev, dayVal]
    );
  }

  async function handleJoin(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    if (isAutomatedBrowser()) {
      setFormError("Automated browsers and AI agents are not allowed on Grid.");
      return;
    }
    if (requireTurnstile && !turnstileToken) {
      setFormError("Please complete the human verification check.");
      return;
    }

    setSubmitting(true);

    try {
      const timezone =
        Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata";

      const res = await fetch("/api/auth/redeem", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: decodedCode,
          displayName,
          handle: handle || displayName,
          email,
          password,
          timezone,
          scheduledDays: selectedDays,
          website,
          turnstileToken,
        }),
      });

      const data = (await res.json()) as {
        ok?: boolean;
        requiresLogin?: boolean;
        error?: string;
      };

      if (!res.ok) {
        setFormError(data.error || "Could not complete signup.");
        setTurnstileReset((n) => n + 1);
        setSubmitting(false);
        return;
      }

      clearClientCache();
      resetPrewarmFlag();
      if (data.requiresLogin) {
        router.push("/login");
      } else {
        router.push("/today");
        router.refresh();
      }
    } catch {
      setFormError("Network error while redeeming invite. Try again.");
      setSubmitting(false);
    }
  }

  return (
    <div className="flex-1 flex flex-col px-5 pt-safe pb-8">
      <div className="py-3 flex items-center justify-between">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs text-muted hover:text-foreground"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back
        </Link>
        <div className="inline-flex items-center gap-1.5">
          <GridLogo className="w-3.5 h-[18px] text-foreground" />
          <span className="text-xs font-bold tracking-[-0.04em]">GRID</span>
        </div>
      </div>

      {validation.state === "loading" && (
        <div className="flex-1 flex flex-col items-center justify-center gap-2 text-xs text-muted">
          <Loader2 className="w-5 h-5 animate-spin text-accent" />
          Checking invitation {decodedCode}...
        </div>
      )}

      {validation.state === "invalid" && (
        <div className="my-auto bg-surface border border-border rounded-2xl p-5 space-y-3 text-center">
          <div className="w-10 h-10 rounded-full bg-red-50 text-red-600 dark:bg-red-950/50 dark:text-red-400 flex items-center justify-center mx-auto">
            <AlertCircle className="w-5 h-5" />
          </div>
          <h1 className="text-lg font-semibold">Invitation unavailable</h1>
          <p className="text-xs text-muted leading-relaxed">
            {validation.error}
          </p>
          <p className="text-xs text-muted">
            Grid requires a valid, unused invite link to register.
          </p>
          <div className="pt-2 flex flex-col gap-2">
            <Link
              href="/login"
              className="w-full py-2.5 rounded-xl bg-foreground text-background text-xs font-medium"
            >
              Sign in to existing account
            </Link>
            <Link
              href="/"
              className="w-full py-2.5 rounded-xl border border-border text-xs font-medium"
            >
              Try another invite code
            </Link>
          </div>
        </div>
      )}

      {validation.state === "valid" && (
        <div className="space-y-5 mt-2">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <AnimatedGridLogo size={42} className="text-foreground" />
              <span className="inline-flex items-center gap-1.5 font-mono text-[11px] bg-accent-soft text-accent px-2.5 py-1 rounded-full">
                <ShieldCheck className="w-3.5 h-3.5" />
                {validation.code}
              </span>
            </div>
            <h1 className="text-2xl font-semibold tracking-tight">
              {validation.inviterName
                ? `${validation.inviterName} invited you to Grid`
                : "You're invited to Grid"}
            </h1>
            <p className="text-sm text-muted leading-relaxed">
              A private chronological feed for close friends and a calm space to
              keep personal commitments—no ads, no reels, no influencers.
            </p>
          </div>

          <div className="bg-surface border border-border rounded-2xl p-4 space-y-2">
            <ul className="text-xs text-muted space-y-1.5 leading-relaxed">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-grid-blue shrink-0 mt-0.5" />
                <span>
                  <strong className="text-foreground">
                    Invite-only &amp; free
                  </strong>{" "}
                  — no ads, no reels, no public feeds.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <Lock className="w-3.5 h-3.5 text-grid-blue shrink-0 mt-0.5" />
                <span>
                  Your habit logs stay private by default. You control what you
                  share and who can check in.
                </span>
              </li>
            </ul>
          </div>

          <form onSubmit={handleJoin} className="space-y-4">
            {/* Hidden honeypot field (never filled by real humans) */}
            <input
              type="text"
              name="website"
              value={website}
              onChange={(e) => setWebsite(e.target.value)}
              tabIndex={-1}
              autoComplete="off"
              aria-hidden="true"
              className="hidden"
            />
            <div className="space-y-2.5">
              <input
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Your name"
                className="w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-base focus:outline-none focus:border-foreground"
              />
              <input
                type="text"
                required
                value={handle}
                onChange={(e) => setHandle(e.target.value)}
                placeholder="Handle (e.g. ananya)"
                className="w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-base font-mono focus:outline-none focus:border-foreground"
              />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Email address"
                className="w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-base focus:outline-none focus:border-foreground"
              />
              <input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Create a password (8+ chars)"
                className="w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-base focus:outline-none focus:border-foreground"
              />
            </div>

            <div className="space-y-2">
              <p className="text-xs font-medium text-foreground">
                Pick your resistance training days
              </p>
              <div className="grid grid-cols-7 gap-1.5">
                {DAYS.map((day) => {
                  const active = selectedDays.includes(day.value);
                  return (
                    <button
                      key={day.value}
                      type="button"
                      onClick={() => toggleDay(day.value)}
                      className={`py-2 rounded-xl text-xs font-medium border transition ${
                        active
                          ? "bg-accent text-white border-accent"
                          : "bg-surface text-muted border-border"
                      }`}
                    >
                      {day.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {formError && (
              <p className="text-xs text-red-700 bg-red-50 border border-red-200 dark:bg-red-950/45 dark:border-red-900/60 dark:text-red-300 rounded-xl p-3">
                {formError}
              </p>
            )}

            <TurnstileWidget
              onToken={setTurnstileToken}
              resetSignal={turnstileReset}
              theme="dark"
            />

            <button
              type="submit"
              disabled={submitting || (requireTurnstile && !turnstileToken)}
              className="duo-btn-blue w-full py-3 text-sm inline-flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              Accept invite &amp; join Grid
            </button>
          </form>
        </div>
      )}
    </div>
  );
}

export default function InviteJoinPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="flex-1 flex items-center justify-center text-xs text-muted">
          Validating invitation...
        </div>
      }
    >
      <InviteJoinContent params={params} />
    </Suspense>
  );
}

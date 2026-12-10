"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowLeft, Loader2, Lock } from "lucide-react";
import { clearClientCache } from "@/lib/client-cache";
import { resetPrewarmFlag } from "@/lib/prefetch";
import {
  isAutomatedBrowser,
  isTurnstileEnabled,
  TurnstileWidget,
} from "@/components/TurnstileWidget";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [website, setWebsite] = useState("");
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [turnstileReset, setTurnstileReset] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const requireTurnstile = isTurnstileEnabled();

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (isAutomatedBrowser()) {
      setError("Automated browsers and AI agents are not allowed on Grid.");
      return;
    }
    if (requireTurnstile && !turnstileToken) {
      setError("Please complete the human verification check.");
      return;
    }

    setLoading(true);

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password, website, turnstileToken }),
      });

      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok) {
        setError(data.error || "Sign in failed.");
        setTurnstileReset((n) => n + 1);
        setLoading(false);
        return;
      }

      clearClientCache();
      resetPrewarmFlag();
      router.push("/");
      router.refresh();
    } catch {
      setError("Network error while signing in.");
      setLoading(false);
    }
  }

  return (
    <div className="flex-1 flex flex-col px-5 pt-safe pb-8">
      <div className="py-3">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs text-muted hover:text-foreground"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back
        </Link>
      </div>

      <div className="my-auto space-y-6">
        <div className="space-y-1.5">
          <div className="w-10 h-10 rounded-xl bg-foreground text-background flex items-center justify-center mb-3">
            <Lock className="w-4 h-4" />
          </div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Sign in to Grid
          </h1>
          <p className="text-sm text-muted">
            Invite-only membership. Need an account? Ask a friend on Grid for a
            single-use invite link.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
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
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Email address"
            className="w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm focus:outline-none focus:border-foreground"
          />
          <input
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Password"
            className="w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm focus:outline-none focus:border-foreground"
          />
          <TurnstileWidget
            onToken={setTurnstileToken}
            resetSignal={turnstileReset}
          />
          <button
            type="submit"
            disabled={loading || (requireTurnstile && !turnstileToken)}
            className="w-full py-3 rounded-xl bg-foreground text-background text-sm font-medium inline-flex items-center justify-center gap-2 disabled:opacity-50 active:scale-[0.99] transition"
          >
            {loading && <Loader2 className="w-4 h-4 animate-spin" />}
            Sign in
          </button>
        </form>

        {error && (
          <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl p-3">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}

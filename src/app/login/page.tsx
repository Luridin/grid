"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, ArrowRight, Loader2 } from "lucide-react";
import { AnimatedGridLogo } from "@/components/GridLogo";
import { GRID_SPRING } from "@/components/UserIdentity";
import { clearClientCache } from "@/lib/client-cache";
import { resetPrewarmFlag } from "@/lib/prefetch";
import { applyTheme, getStoredTheme } from "@/lib/theme";
import {
  isAutomatedBrowser,
  isTurnstileEnabled,
  TurnstileWidget,
} from "@/components/TurnstileWidget";

const MINI_GRID_DAYS = ["M", "T", "W", "T", "F", "S", "S"] as const;

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [website, setWebsite] = useState("");
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [turnstileReset, setTurnstileReset] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [shakeKey, setShakeKey] = useState(0);
  const [loading, setLoading] = useState(false);

  const requireTurnstile = isTurnstileEnabled();

  useEffect(() => {
    applyTheme(getStoredTheme(), { forceDark: true });
  }, []);

  function triggerError(message: string) {
    setError(message);
    setShakeKey((k) => k + 1);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (isAutomatedBrowser()) {
      triggerError("Automated browsers and AI agents are not allowed on Grid.");
      return;
    }
    if (requireTurnstile && !turnstileToken) {
      triggerError("Please complete the human verification check.");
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
        triggerError(data.error || "Sign in failed.");
        setTurnstileReset((n) => n + 1);
        setLoading(false);
        return;
      }

      clearClientCache();
      resetPrewarmFlag();
      router.push("/");
      router.refresh();
    } catch {
      triggerError("Network error while signing in.");
      setLoading(false);
    }
  }

  return (
    <div
      style={{ colorScheme: "dark" }}
      className="flex-1 flex flex-col px-5 pt-safe pb-8 bg-[#090b0f] text-[#f4f6fa]"
    >
      <div className="py-3 flex items-center justify-between">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#8b94a5] hover:text-white transition"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back
        </Link>
        <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#8b94a5]">
          Members Only
        </span>
      </div>

      <div className="my-auto space-y-5 py-2">
        {/* Animated Obsidian Hero Showcase */}
        <motion.section
          initial={{ opacity: 0, y: 14, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
          className="relative overflow-hidden rounded-3xl bg-[#12151c] text-white bg-dot-grid-dark border border-[#222834] px-6 pt-7 pb-6 shadow-[0_24px_56px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(255,255,255,0.06)]"
        >
          {/* Subtle ambient drifting cobalt orb */}
          <motion.div
            aria-hidden="true"
            animate={{
              x: [-24, 28, -24],
              y: [-16, 14, -16],
              opacity: [0.22, 0.42, 0.22],
            }}
            transition={{
              duration: 7.5,
              repeat: Infinity,
              ease: "easeInOut",
            }}
            className="absolute -top-14 left-1/2 -translate-x-1/2 w-56 h-56 rounded-full bg-grid-blue/35 blur-3xl pointer-events-none"
          />

          <div className="relative z-10 flex flex-col items-center text-center">
            <AnimatedGridLogo size={70} className="text-white" />

            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.45, duration: 0.4, ease: "easeOut" }}
              className="mt-4 space-y-1.5"
            >
              <div className="inline-flex items-center gap-2">
                <span className="text-2xl font-bold tracking-[-0.04em]">
                  GRID
                </span>
                <span className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.15em] text-[#60a5fa] bg-white/10 border border-white/10 px-2.5 py-0.5 rounded-full">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#3b82f6] animate-pulse" />
                  Live
                </span>
              </div>
              <p className="text-xs text-white/60 max-w-[240px] mx-auto leading-relaxed">
                Keep your streak alive with the close friends who actually count.
              </p>
            </motion.div>

            {/* Animated 7-day Grid Fill wave preview */}
            <motion.div
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.65, duration: 0.35 }}
              className="mt-5 w-full max-w-[250px] grid grid-cols-7 gap-1.5"
              aria-hidden="true"
            >
              {MINI_GRID_DAYS.map((day, idx) => {
                const isLit = idx < 6;
                return (
                  <motion.div
                    key={`${day}-${idx}`}
                    initial={{ scale: 0.7, opacity: 0 }}
                    animate={
                      isLit
                        ? {
                            scale: [0.92, 1.06, 1],
                            opacity: [0.65, 1, 0.92],
                          }
                        : { scale: 1, opacity: 1 }
                    }
                    transition={{
                      delay: 0.72 + idx * 0.07,
                      duration: 0.45,
                      ...(isLit
                        ? {
                            repeat: Infinity,
                            repeatDelay: 4.5,
                            repeatType: "mirror" as const,
                          }
                        : {}),
                    }}
                    className={`h-7 rounded-lg flex items-center justify-center font-mono text-[10px] font-semibold border ${
                      isLit
                        ? "bg-grid-blue/90 border-[#60a5fa]/50 text-white shadow-[0_0_12px_rgba(59,130,246,0.35)]"
                        : "bg-white/6 border-white/15 text-white/45 border-dashed"
                    }`}
                  >
                    {day}
                  </motion.div>
                );
              })}
            </motion.div>
          </div>
        </motion.section>

        {/* Tactile Sign-In Form */}
        <motion.form
          key={shakeKey}
          initial={shakeKey > 0 ? { x: 0 } : { opacity: 0, y: 14 }}
          animate={
            shakeKey > 0
              ? { x: [0, -8, 8, -5, 5, 0], opacity: 1, y: 0 }
              : { opacity: 1, y: 0 }
          }
          transition={
            shakeKey > 0
              ? { duration: 0.35 }
              : { delay: 0.28, ...GRID_SPRING }
          }
          onSubmit={handleSubmit}
          className="space-y-3"
        >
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
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Email address"
            className="w-full rounded-2xl border border-[#222834] bg-[#12151c] text-[#f4f6fa] placeholder:text-[#8b94a5] px-4 py-3.5 text-base focus:outline-none focus:border-[#3b82f6] focus:ring-2 focus:ring-[#3b82f6]/20 transition"
          />
          <input
            type="password"
            required
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Password"
            className="w-full rounded-2xl border border-[#222834] bg-[#12151c] text-[#f4f6fa] placeholder:text-[#8b94a5] px-4 py-3.5 text-base focus:outline-none focus:border-[#3b82f6] focus:ring-2 focus:ring-[#3b82f6]/20 transition"
          />

          <TurnstileWidget
            onToken={setTurnstileToken}
            resetSignal={turnstileReset}
            theme="dark"
          />

          <motion.button
            type="submit"
            disabled={loading || (requireTurnstile && !turnstileToken)}
            whileTap={{ scale: 0.985 }}
            className="duo-btn-blue w-full py-3.5 text-sm inline-flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {loading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <>
                Sign in
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </motion.button>
        </motion.form>

        <AnimatePresence>
          {error && (
            <motion.p
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              className="text-xs text-red-300 bg-red-950/45 border border-red-900/60 rounded-2xl px-4 py-3"
            >
              {error}
            </motion.p>
          )}
        </AnimatePresence>

        <motion.p
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.55 }}
          className="text-center text-xs text-[#8b94a5] pt-1"
        >
          Have an invite code?{" "}
          <Link href="/" className="font-semibold text-[#60a5fa] hover:underline">
            Join with invite
          </Link>
        </motion.p>
      </div>
    </div>
  );
}

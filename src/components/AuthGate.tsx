"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { motion } from "framer-motion";
import { ArrowRight } from "lucide-react";
import { AnimatedGridLogo } from "@/components/GridLogo";
import { GRID_SPRING } from "@/components/UserIdentity";

export function AuthGate() {
  const router = useRouter();
  const [inviteCode, setInviteCode] = useState("");

  function handleInviteSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = inviteCode.trim();
    if (!cleaned) return;
    router.push(`/invite/${encodeURIComponent(cleaned)}`);
  }

  return (
    <div className="flex-1 flex flex-col justify-between px-5 pt-safe pb-10">
      <div className="pt-8 space-y-6">
        <motion.div
          initial={{ opacity: 0, y: 14, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
          className="relative overflow-hidden rounded-3xl bg-obsidian text-white bg-dot-grid-dark border border-white/10 p-6 shadow-[0_18px_40px_rgba(11,13,17,0.28)] space-y-5"
        >
          <motion.div
            aria-hidden="true"
            animate={{
              x: [-20, 24, -20],
              opacity: [0.2, 0.38, 0.2],
            }}
            transition={{ duration: 7, repeat: Infinity, ease: "easeInOut" }}
            className="absolute -top-12 right-0 w-44 h-44 rounded-full bg-grid-blue/35 blur-3xl pointer-events-none"
          />

          <div className="relative z-10 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <AnimatedGridLogo size={34} className="text-white" />
              <span className="text-xl font-bold tracking-[-0.04em]">GRID</span>
            </div>
            <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#60a5fa] bg-white/10 border border-white/10 px-2.5 py-1 rounded-full">
              Invite Only
            </span>
          </div>

          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.3, duration: 0.4 }}
            className="relative z-10 space-y-2 pt-2"
          >
            <h1 className="text-2xl font-bold tracking-[-0.03em] leading-tight">
              Show up daily with the people who matter.
            </h1>
            <p className="text-xs text-white/60 leading-relaxed">
              Private habits, live accountability, zero noise.
            </p>
          </motion.div>
        </motion.div>

        <motion.form
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.22, ...GRID_SPRING }}
          onSubmit={handleInviteSubmit}
          className="space-y-3"
        >
          <input
            type="text"
            value={inviteCode}
            onChange={(e) => setInviteCode(e.target.value)}
            placeholder="Enter invite code"
            className="w-full rounded-2xl border border-border bg-surface px-4 py-3.5 text-sm font-mono focus:outline-none focus:border-grid-blue focus:ring-2 focus:ring-grid-blue/15 transition"
          />
          <button
            type="submit"
            className="duo-btn-blue w-full py-3.5 text-sm inline-flex items-center justify-center gap-1.5"
          >
            Continue
            <ArrowRight className="w-4 h-4" />
          </button>
        </motion.form>
      </div>

      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.45 }}
        className="pt-6 text-center"
      >
        <Link
          href="/login"
          className="text-xs font-semibold text-muted hover:text-foreground transition"
        >
          Already a member? <span className="text-grid-blue">Sign in</span>
        </Link>
      </motion.div>
    </div>
  );
}

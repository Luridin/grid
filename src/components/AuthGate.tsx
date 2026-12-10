"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowRight } from "lucide-react";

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
        <div className="rounded-3xl bg-obsidian text-white bg-dot-grid-dark border border-white/10 p-6 shadow-[0_18px_40px_rgba(11,13,17,0.25)] space-y-5">
          <div className="flex items-center justify-between">
            <span className="text-xl font-bold tracking-[-0.04em]">GRID</span>
            <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#60a5fa] bg-white/10 px-2.5 py-1 rounded-full">
              Invite Only
            </span>
          </div>

          <div className="space-y-2 pt-2">
            <h1 className="text-2xl font-bold tracking-[-0.03em] leading-tight">
              Show up daily with the people who matter.
            </h1>
            <p className="text-xs text-white/60 leading-relaxed">
              Private habits, live accountability, zero noise.
            </p>
          </div>
        </div>

        <form onSubmit={handleInviteSubmit} className="space-y-3">
          <input
            type="text"
            value={inviteCode}
            onChange={(e) => setInviteCode(e.target.value)}
            placeholder="Enter invite code"
            className="w-full rounded-2xl border border-border bg-surface px-4 py-3.5 text-sm font-mono focus:outline-none focus:border-grid-blue"
          />
          <button
            type="submit"
            className="duo-btn-blue w-full py-3.5 text-sm inline-flex items-center justify-center gap-1.5"
          >
            Continue
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>
      </div>

      <div className="pt-6 text-center">
        <Link
          href="/login"
          className="text-xs font-semibold text-muted hover:text-foreground transition"
        >
          Already a member? <span className="text-grid-blue">Sign in</span>
        </Link>
      </div>
    </div>
  );
}

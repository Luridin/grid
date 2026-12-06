"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowRight, Lock, Ticket } from "lucide-react";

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
    <div className="flex-1 flex flex-col justify-center px-5 py-12 space-y-6">
      <div className="space-y-2.5">
        <div className="w-11 h-11 rounded-2xl bg-foreground text-background flex items-center justify-center">
          <Lock className="w-5 h-5" />
        </div>
        <h1 className="text-2xl font-semibold tracking-tight">Grid</h1>
        <p className="text-sm text-muted leading-relaxed">
          An invite-only chronological feed for close friends and private
          personal commitments. No ads, no reels, no infinite scroll.
        </p>
      </div>

      <form
        onSubmit={handleInviteSubmit}
        className="bg-surface border border-border rounded-2xl p-4 space-y-3"
      >
        <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
          <Ticket className="w-4 h-4 text-accent" />
          Have an invite code?
        </div>
        <input
          type="text"
          value={inviteCode}
          onChange={(e) => setInviteCode(e.target.value)}
          placeholder="e.g. GRID-FOUNDER-001"
          className="w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm font-mono focus:outline-none focus:border-foreground"
        />
        <button
          type="submit"
          className="w-full py-2.5 rounded-xl bg-foreground text-background text-sm font-medium inline-flex items-center justify-center gap-1.5 active:scale-[0.99] transition"
        >
          Continue with invite
          <ArrowRight className="w-4 h-4" />
        </button>
      </form>

      <div className="text-center space-y-2">
        <p className="text-xs text-muted">Already a member?</p>
        <Link
          href="/login"
          className="inline-flex items-center justify-center w-full py-2.5 rounded-xl border border-border bg-surface text-sm font-medium hover:bg-surface-muted transition"
        >
          Sign in with email &amp; password
        </Link>
      </div>
    </div>
  );
}

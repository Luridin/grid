"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Copy, Loader2, ShieldBan, UserPlus, X } from "lucide-react";
import { AuthGate } from "@/components/AuthGate";
import { useLiveStreaks } from "@/components/LiveStreakProvider";
import { UserIdentity } from "@/components/UserIdentity";
import { MemberAvatar } from "@/components/MemberAvatar";
import { getCached, setCached } from "@/lib/client-cache";
import type { LiveStreakBadgeData } from "@/lib/live-streaks";

type InviteRow = {
  id: string;
  code: string;
  status: "reserved" | "redeemed" | "revoked" | "expired";
  created_at: string;
  redeemed_at: string | null;
};

type FriendRow = {
  id: string;
  displayName: string;
  handle: string;
  nudgeOptIn: boolean;
  liveStreak?: LiveStreakBadgeData;
};

type CirclePayload = {
  authenticated: boolean;
  freeInvitesRemaining?: number;
  invites?: InviteRow[];
  friends?: FriendRow[];
  liveStreaks?: Record<string, LiveStreakBadgeData>;
};

export default function CirclePage() {
  const { hydrateStreaks } = useLiveStreaks();
  const cached = getCached<CirclePayload>("circle");
  const [loading, setLoading] = useState(!cached);
  const [authenticated, setAuthenticated] = useState(
    Boolean(cached?.authenticated)
  );
  const [remainingInvites, setRemainingInvites] = useState(
    cached?.freeInvitesRemaining ?? 50
  );
  const [invites, setInvites] = useState<InviteRow[]>(cached?.invites ?? []);
  const [friends, setFriends] = useState<FriendRow[]>(cached?.friends ?? []);
  const [creatingInvite, setCreatingInvite] = useState(false);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadCircle = useCallback(async () => {
    try {
      const res = await fetch("/api/circle", { cache: "no-store" });
      const data = (await res.json()) as CirclePayload;
      if (!data.authenticated) {
        setAuthenticated(false);
        setLoading(false);
        return;
      }
      setCached("circle", data);
      setAuthenticated(true);
      setRemainingInvites(data.freeInvitesRemaining ?? 0);
      setInvites(data.invites ?? []);
      setFriends(data.friends ?? []);
      if (data.liveStreaks) {
        hydrateStreaks(data.liveStreaks);
      }
    } finally {
      setLoading(false);
    }
  }, [hydrateStreaks]);

  useEffect(() => {
    void loadCircle();
  }, [loadCircle]);

  async function createInvite() {
    setError(null);
    setCreatingInvite(true);
    try {
      const res = await fetch("/api/invites", { method: "POST" });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error || "Could not create invite.");
      } else {
        await loadCircle();
      }
    } finally {
      setCreatingInvite(false);
    }
  }

  async function revokeInvite(inviteId: string) {
    setError(null);
    const res = await fetch(`/api/invites/${inviteId}`, { method: "DELETE" });
    if (res.ok) {
      await loadCircle();
    }
  }

  async function toggleNudge(friend: FriendRow) {
    const nextEnabled = !friend.nudgeOptIn;
    setFriends((prev) =>
      prev.map((f) =>
        f.id === friend.id ? { ...f, nudgeOptIn: nextEnabled } : f
      )
    );
    const res = await fetch("/api/nudge-permissions", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ friendId: friend.id, enabled: nextEnabled }),
    });
    if (!res.ok) {
      await loadCircle();
    }
  }

  async function blockFriend(friend: FriendRow) {
    const confirmed = window.confirm(
      `Block ${friend.displayName}? They will lose access to your posts and live streak.`
    );
    if (!confirmed) return;

    const res = await fetch(`/api/connections/${friend.id}`, {
      method: "PATCH",
    });
    if (res.ok) {
      await loadCircle();
    }
  }

  async function copyLink(code: string) {
    const origin =
      typeof window !== "undefined" ? window.location.origin : "";
    const url = `${origin}/invite/${code}`;
    try {
      await navigator.clipboard.writeText(url);
    } finally {
      setCopiedCode(code);
      setTimeout(() => setCopiedCode(null), 2000);
    }
  }

  if (loading) {
    return (
      <div className="flex-1 flex items-center justify-center py-20 text-xs text-muted gap-2">
        <Loader2 className="w-4 h-4 animate-spin text-grid-blue" />
        Loading...
      </div>
    );
  }

  if (!authenticated) {
    return <AuthGate />;
  }

  const pendingInvites = invites.filter((i) => i.status === "reserved");
  const redeemedCount = invites.filter((i) => i.status === "redeemed").length;

  return (
    <div className="flex flex-col">
      <header className="sticky top-0 z-30 bg-background/85 backdrop-blur-xl border-b border-border/70 px-5 pt-safe pb-3 flex items-center justify-between">
        <h1 className="text-xl font-bold tracking-[-0.03em]">Circle</h1>
        <span className="font-mono text-xs text-muted">
          {friends.length} {friends.length === 1 ? "member" : "members"}
        </span>
      </header>

      <div className="px-4 py-4 space-y-5">
        {/* Obsidian Club Pass / Invites Hero */}
        <section className="rounded-3xl bg-obsidian text-white bg-dot-grid-dark border border-white/10 p-5 shadow-[0_14px_32px_rgba(11,13,17,0.22)] space-y-4">
          <div className="flex items-end justify-between">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-white/55">
                Club Passes
              </p>
              <div className="flex items-baseline gap-2 mt-1">
                <span className="text-4xl font-bold font-mono tracking-[-0.04em] leading-none">
                  {remainingInvites}
                </span>
                <span className="text-xs text-white/55 font-mono">
                  / 50 left
                </span>
              </div>
            </div>
            {redeemedCount > 0 && (
              <span className="text-[11px] font-mono text-[#60a5fa]">
                {redeemedCount} joined
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={() => void createInvite()}
            disabled={creatingInvite || remainingInvites <= 0}
            className="duo-btn-blue w-full py-2.5 text-xs inline-flex items-center justify-center gap-1.5 disabled:opacity-40"
          >
            {creatingInvite ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <UserPlus className="w-3.5 h-3.5" />
            )}
            Create invite link
          </button>

          {error && (
            <p className="text-xs text-red-300 bg-red-950/60 border border-red-800/60 rounded-xl p-2.5">
              {error}
            </p>
          )}

          {pendingInvites.length > 0 && (
            <div className="pt-2 border-t border-white/10 space-y-2">
              {pendingInvites.map((inv) => (
                <div
                  key={inv.id}
                  className="flex items-center justify-between gap-2 bg-white/8 border border-white/10 rounded-xl px-3 py-2"
                >
                  <span className="font-mono text-xs text-white/90 truncate">
                    {inv.code}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => void copyLink(inv.code)}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold bg-white text-obsidian px-2.5 py-1 rounded-lg active:scale-95 transition"
                    >
                      {copiedCode === inv.code ? (
                        <>
                          <Check className="w-3 h-3 text-grid-blue" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          Copy
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => void revokeInvite(inv.id)}
                      aria-label="Revoke invite"
                      className="p-1 text-white/50 hover:text-white transition"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Clean Hairline Roster */}
        <section className="space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted px-1">
            Members
          </p>

          {friends.length === 0 ? (
            <div className="club-panel p-6 text-center text-xs text-muted">
              Share an invite link above to bring close friends into your
              circle.
            </div>
          ) : (
            <ul className="club-panel divide-y divide-border overflow-hidden">
              {friends.map((friend) => (
                <li
                  key={friend.id}
                  className="px-4 py-3.5 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <MemberAvatar
                      seed={friend.id}
                      name={friend.displayName}
                      size="md"
                    />
                    <UserIdentity
                      userId={friend.id}
                      name={friend.displayName}
                      handle={friend.handle}
                      initialStreak={friend.liveStreak}
                      size="sm"
                    />
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => void toggleNudge(friend)}
                      className={`text-[11px] font-semibold px-2.5 py-1 rounded-full border transition ${
                        friend.nudgeOptIn
                          ? "bg-grid-blue-soft border-grid-blue/35 text-grid-blue"
                          : "bg-surface-muted border-transparent text-muted hover:text-foreground"
                      }`}
                    >
                      {friend.nudgeOptIn ? "Nudges on" : "Nudges off"}
                    </button>
                    <button
                      type="button"
                      onClick={() => void blockFriend(friend)}
                      aria-label={`Block ${friend.displayName}`}
                      title="Block"
                      className="p-1.5 text-muted hover:text-red-500 rounded-lg transition"
                    >
                      <ShieldBan className="w-4 h-4" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

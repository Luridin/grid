"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Check,
  Copy,
  Loader2,
  ShieldBan,
  Ticket,
  UserPlus,
} from "lucide-react";
import { AuthGate } from "@/components/AuthGate";
import { useLiveStreaks } from "@/components/LiveStreakProvider";
import { UserIdentity } from "@/components/UserIdentity";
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
      `Block ${friend.displayName}? They will immediately lose access to your restricted posts, private photos, and check-in nudges.`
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
        <Loader2 className="w-4 h-4 animate-spin text-accent" />
        Loading your circle...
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
      <header className="sticky top-0 z-30 bg-background/90 backdrop-blur-md border-b border-border px-5 pt-safe pb-3">
        <h1 className="text-lg font-semibold tracking-tight">Circle</h1>
        <p className="text-xs text-muted">
          Invite-only connections &amp; check-in permissions
        </p>
      </header>

      <div className="px-4 py-4 space-y-4">
        <section className="bg-surface border border-border rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Ticket className="w-4 h-4 text-accent" />
              <h2 className="text-sm font-semibold">Invite allowance</h2>
            </div>
            <span className="font-mono text-xs bg-surface-muted px-2.5 py-1 rounded-full">
              {remainingInvites} / 50 left
            </span>
          </div>

          <p className="text-xs text-muted leading-relaxed">
            Sending an invite reserves a slot and consumes it on first
            redemption. Redeemed so far:{" "}
            <span className="font-mono text-foreground">{redeemedCount}</span>.
          </p>

          <button
            type="button"
            onClick={() => void createInvite()}
            disabled={creatingInvite || remainingInvites <= 0}
            className="w-full py-2.5 rounded-xl bg-foreground text-background text-xs font-medium inline-flex items-center justify-center gap-1.5 disabled:opacity-40 active:scale-[0.99] transition"
          >
            {creatingInvite ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <UserPlus className="w-3.5 h-3.5" />
            )}
            Create single-use invite link
          </button>

          {error && (
            <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl p-2.5">
              {error}
            </p>
          )}

          {pendingInvites.length > 0 && (
            <div className="pt-1 space-y-2">
              <p className="text-[11px] font-medium text-muted uppercase tracking-wider">
                Pending ({pendingInvites.length})
              </p>
              {pendingInvites.map((inv) => (
                <div
                  key={inv.id}
                  className="flex items-center justify-between gap-2 bg-surface-muted rounded-xl px-3 py-2"
                >
                  <span className="font-mono text-xs text-foreground truncate">
                    {inv.code}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => void copyLink(inv.code)}
                      className="inline-flex items-center gap-1 text-[11px] font-medium bg-surface border border-border px-2 py-1 rounded-lg"
                    >
                      {copiedCode === inv.code ? (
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
                    <button
                      type="button"
                      onClick={() => void revokeInvite(inv.id)}
                      className="text-[11px] text-muted hover:text-foreground px-1.5 py-1"
                    >
                      Revoke
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="bg-surface border border-border rounded-2xl p-4 space-y-3">
          <div>
            <h2 className="text-sm font-semibold">
              Friends ({friends.length})
            </h2>
            <p className="text-xs text-muted mt-0.5">
              Opt friends in for missed check-in prompts. Blocking immediately
              revokes access to your restricted posts and media.
            </p>
          </div>

          {friends.length === 0 ? (
            <p className="text-xs text-muted py-2">
              No friends connected yet. Share a single-use invite link above to
              bring your first circle onto Grid.
            </p>
          ) : (
            <ul className="divide-y divide-border">
              {friends.map((friend) => (
                <li
                  key={friend.id}
                  className="py-3 first:pt-1 last:pb-0 flex items-center justify-between gap-3"
                >
                  <UserIdentity
                    userId={friend.id}
                    name={friend.displayName}
                    handle={friend.handle}
                    initialStreak={friend.liveStreak}
                    size="sm"
                  />

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void toggleNudge(friend)}
                      className={`text-[11px] font-medium px-2.5 py-1 rounded-full border transition ${
                        friend.nudgeOptIn
                          ? "bg-accent-soft border-accent text-accent"
                          : "bg-surface-muted border-border text-muted"
                      }`}
                    >
                      {friend.nudgeOptIn ? "Check-ins on" : "Check-ins off"}
                    </button>
                    <button
                      type="button"
                      onClick={() => void blockFriend(friend)}
                      aria-label={`Block ${friend.displayName}`}
                      title="Block and revoke access"
                      className="p-1.5 text-muted hover:text-red-600 rounded-lg transition"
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

"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import {
  ArrowLeft,
  Check,
  Copy,
  Handshake,
  Loader2,
  ShieldBan,
  UserPlus,
  X,
} from "lucide-react";
import { AuthGate } from "@/components/AuthGate";
import { useLiveStreaks } from "@/components/LiveStreakProvider";
import { UserIdentity } from "@/components/UserIdentity";
import { MemberAvatar } from "@/components/MemberAvatar";
import { GridLogo } from "@/components/GridLogo";
import { IntroduceFriendsModal } from "@/components/ProfileModals";
import { ConfirmSheet } from "@/components/ConfirmSheet";
import { CircleSkeleton } from "@/components/GridSkeletons";
import {
  getCached,
  readPersistedCache,
  setCached,
} from "@/lib/client-cache";
import { buildInviteUrl, formatInviteDisplayUrl } from "@/lib/app-url";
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
  avatarUrl?: string | null;
  nudgeOptIn: boolean;
  liveStreak?: LiveStreakBadgeData;
};

type PendingIntro = {
  id: string;
  otherUserId: string;
  otherName: string;
  otherHandle: string;
  otherAvatarUrl?: string | null;
  introducerName: string | null;
  iAccepted: boolean;
  createdAt: string;
};

type CirclePayload = {
  authenticated: boolean;
  freeInvitesRemaining?: number;
  unlimitedInvites?: boolean;
  invites?: InviteRow[];
  friends?: FriendRow[];
  pendingIntroductions?: PendingIntro[];
  liveStreaks?: Record<string, LiveStreakBadgeData>;
};

export default function CirclePage() {
  const router = useRouter();
  const { hydrateStreaks } = useLiveStreaks();
  const cached = getCached<CirclePayload>("circle");
  const [loading, setLoading] = useState(!cached);
  const [authenticated, setAuthenticated] = useState(
    Boolean(cached?.authenticated)
  );
  const [remainingInvites, setRemainingInvites] = useState(
    cached?.freeInvitesRemaining ?? 50
  );
  const [unlimitedInvites, setUnlimitedInvites] = useState(
    Boolean(cached?.unlimitedInvites)
  );
  const [invites, setInvites] = useState<InviteRow[]>(cached?.invites ?? []);
  const [friends, setFriends] = useState<FriendRow[]>(cached?.friends ?? []);
  const [pendingIntros, setPendingIntros] = useState<PendingIntro[]>(
    cached?.pendingIntroductions ?? []
  );

  const [creatingInvite, setCreatingInvite] = useState(false);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [introOpen, setIntroOpen] = useState(false);
  const [respondingId, setRespondingId] = useState<string | null>(null);
  const [friendToBlock, setFriendToBlock] = useState<FriendRow | null>(null);
  const [blockingBusy, setBlockingBusy] = useState(false);

  const loadCircle = useCallback(async () => {
    try {
      const req = fetch("/api/circle", { cache: "no-store" });
      await Promise.resolve();
      const persisted = readPersistedCache<CirclePayload>("circle");
      if (persisted?.authenticated) {
        setAuthenticated(true);
        setRemainingInvites(persisted.freeInvitesRemaining ?? 0);
        setUnlimitedInvites(Boolean(persisted.unlimitedInvites));
        setInvites(persisted.invites ?? []);
        setFriends(persisted.friends ?? []);
        setPendingIntros(persisted.pendingIntroductions ?? []);
        if (persisted.liveStreaks) {
          hydrateStreaks(persisted.liveStreaks);
        }
        setLoading(false);
      }

      const res = await req;
      const data = (await res.json()) as CirclePayload;
      if (!data.authenticated) {
        setAuthenticated(false);
        setLoading(false);
        return;
      }
      setCached("circle", data);
      setAuthenticated(true);
      setRemainingInvites(data.freeInvitesRemaining ?? 0);
      setUnlimitedInvites(Boolean(data.unlimitedInvites));
      setInvites(data.invites ?? []);
      setFriends(data.friends ?? []);
      setPendingIntros(data.pendingIntroductions ?? []);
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
    if (res.ok) await loadCircle();
  }

  async function respondToIntro(
    otherUserId: string,
    action: "accept" | "decline"
  ) {
    setRespondingId(otherUserId);
    try {
      const res = await fetch(`/api/connections/${otherUserId}/respond`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      if (res.ok) await loadCircle();
    } finally {
      setRespondingId(null);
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
    if (!res.ok) await loadCircle();
  }

  async function blockFriend(friend: FriendRow) {
    setBlockingBusy(true);
    try {
      const res = await fetch(`/api/connections/${friend.id}`, {
        method: "PATCH",
      });
      if (res.ok) {
        setFriendToBlock(null);
        await loadCircle();
      }
    } finally {
      setBlockingBusy(false);
    }
  }

  async function copyLink(code: string) {
    const runtimeOrigin =
      typeof window !== "undefined" ? window.location.origin : null;
    const url = buildInviteUrl(code, runtimeOrigin);
    try {
      await navigator.clipboard.writeText(url);
    } finally {
      setCopiedCode(code);
      setTimeout(() => setCopiedCode(null), 2000);
    }
  }

  if (loading) {
    return <CircleSkeleton />;
  }

  if (!authenticated) {
    return <AuthGate />;
  }

  const pendingInvites = invites.filter((i) => i.status === "reserved");
  const redeemedCount = invites.filter((i) => i.status === "redeemed").length;

  return (
    <div className="flex flex-col">
      <header className="sticky top-0 z-30 bg-background/85 backdrop-blur-xl border-b border-border/70 px-4 pt-safe pb-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => router.back()}
            aria-label="Back to Profile"
            className="p-1.5 -ml-1 rounded-full hover:bg-surface-muted transition"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="flex items-center gap-1.5">
            <GridLogo className="w-[18px] h-6 text-foreground" />
            <h1 className="text-xl font-bold tracking-[-0.04em]">GRID</h1>
          </div>
          <span className="text-xs font-medium text-muted">/ Circle</span>
        </div>

        <div className="flex items-center gap-2">
          {friends.length >= 2 && (
            <button
              type="button"
              onClick={() => setIntroOpen(true)}
              className="duo-btn-outline inline-flex items-center gap-1.5 text-xs px-3 py-1.5"
            >
              <Handshake className="w-3.5 h-3.5 text-grid-blue" />
              Introduce
            </button>
          )}
          <span className="font-mono text-xs text-muted">{friends.length}</span>
        </div>
      </header>

      <div className="px-4 py-4 space-y-5">
        {notice && (
          <div className="flex items-center justify-between gap-2 text-xs text-grid-blue bg-grid-blue-soft rounded-xl px-3.5 py-2.5 font-medium">
            <span>{notice}</span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              aria-label="Dismiss"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Obsidian Club Pass / Invites Hero */}
        <section className="rounded-3xl bg-obsidian text-white bg-dot-grid-dark border border-white/10 p-5 shadow-[0_14px_32px_rgba(11,13,17,0.22)] space-y-4">
          <div className="flex items-end justify-between">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-white/55">
                Club Passes
              </p>
              <div className="flex items-baseline gap-2 mt-1">
                <span className="text-4xl font-bold font-mono tracking-[-0.04em] leading-none">
                  {unlimitedInvites ? "∞" : remainingInvites}
                </span>
                <span className="text-xs text-white/55 font-mono">
                  {unlimitedInvites ? "Unlimited · Founder" : "/ 50 left"}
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
            disabled={
              creatingInvite || (!unlimitedInvites && remainingInvites <= 0)
            }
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
                  <div className="min-w-0">
                    <span className="font-mono text-xs text-white/90 truncate block">
                      {inv.code}
                    </span>
                    <span className="font-mono text-[10px] text-white/50 truncate block">
                      {formatInviteDisplayUrl(inv.code)}
                    </span>
                  </div>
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

        {/* Pending Friend Introductions */}
        {pendingIntros.length > 0 && (
          <section className="space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted px-1">
              Introductions ({pendingIntros.length})
            </p>
            <ul className="club-panel divide-y divide-border overflow-hidden">
              {pendingIntros.map((intro) => (
                <li
                  key={intro.id}
                  className="px-4 py-3.5 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <MemberAvatar
                      seed={intro.otherUserId}
                      name={intro.otherName}
                      handle={intro.otherHandle}
                      avatarUrl={intro.otherAvatarUrl}
                      size="md"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold truncate">
                        {intro.otherName}
                      </p>
                      <p className="text-[11px] text-muted truncate">
                        {intro.introducerName
                          ? `Via ${intro.introducerName}`
                          : `@${intro.otherHandle}`}
                      </p>
                    </div>
                  </div>

                  {intro.iAccepted ? (
                    <span className="font-mono text-[11px] text-muted shrink-0">
                      Waiting...
                    </span>
                  ) : (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={respondingId === intro.otherUserId}
                        onClick={() =>
                          void respondToIntro(intro.otherUserId, "accept")
                        }
                        className="duo-btn-blue px-3 py-1.5 text-xs disabled:opacity-50"
                      >
                        Accept
                      </button>
                      <button
                        type="button"
                        disabled={respondingId === intro.otherUserId}
                        onClick={() =>
                          void respondToIntro(intro.otherUserId, "decline")
                        }
                        aria-label="Decline introduction"
                        className="p-1.5 text-muted hover:text-foreground"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Members Roster */}
        <section className="space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted px-1">
            Members ({friends.length})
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
                  <Link
                    href={`/u/${encodeURIComponent(friend.handle || friend.id)}`}
                    className="flex items-center gap-3 min-w-0 flex-1 group"
                  >
                    <MemberAvatar
                      seed={friend.id}
                      name={friend.displayName}
                      handle={friend.handle}
                      avatarUrl={friend.avatarUrl}
                      size="md"
                      className="group-hover:ring-grid-blue transition"
                    />
                    <UserIdentity
                      userId={friend.id}
                      name={friend.displayName}
                      handle={friend.handle}
                      initialStreak={friend.liveStreak}
                      size="sm"
                    />
                  </Link>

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
                      onClick={() => setFriendToBlock(friend)}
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

      <IntroduceFriendsModal
        open={introOpen}
        onClose={() => setIntroOpen(false)}
        friends={friends}
        onSuccess={(msg) => setNotice(msg)}
      />

      <ConfirmSheet
        open={Boolean(friendToBlock)}
        title={
          friendToBlock ? `Block ${friendToBlock.displayName}?` : "Block member?"
        }
        description="They will immediately lose access to your posts, timeline, and live streak."
        confirmLabel="Block member"
        busy={blockingBusy}
        onCancel={() => setFriendToBlock(null)}
        onConfirm={() => {
          if (friendToBlock) {
            return blockFriend(friendToBlock);
          }
        }}
      />
    </div>
  );
}

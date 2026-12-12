"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Suspense,
  useCallback,
  useEffect,
  useState,
  useSyncExternalStore,
} from "react";
import { motion } from "framer-motion";
import {
  Check,
  Copy,
  Handshake,
  Loader2,
  Settings,
  ShieldBan,
  Trash2,
  UserPlus,
  X,
} from "lucide-react";
import { AuthGate } from "@/components/AuthGate";
import {
  useLiveStreak,
  useLiveStreaks,
} from "@/components/LiveStreakProvider";
import {
  GRID_SPRING,
  StreakPill,
  UserIdentity,
} from "@/components/UserIdentity";
import {
  clearLocalAvatarOverrides,
  MemberAvatar,
  setLocalAvatarOverride,
} from "@/components/MemberAvatar";
import { CircleNavIcon, TimelineNavIcon } from "@/components/NavIcons";
import {
  EditProfileSheet,
  IntroduceFriendsModal,
  SettingsSheet,
} from "@/components/ProfileModals";
import {
  clearClientCache,
  deleteCached,
  getCached,
  readPersistedCache,
  setCached,
} from "@/lib/client-cache";
import { resetPrewarmFlag } from "@/lib/prefetch";
import {
  resetTourSessionCheck,
  triggerFirstTimeTourIfNeeded,
} from "@/lib/guided-tour";
import type { LiveStreakBadgeData } from "@/lib/live-streaks";
import {
  applyTheme,
  getStoredTheme,
  setThemePreference,
  type ThemePreference,
} from "@/lib/theme";
import { isSoundMuted, playHabitPop, setSoundMuted } from "@/lib/sound";

type AccountPayload = {
  authenticated: boolean;
  userId?: string;
  email?: string;
  avatarUrl?: string | null;
  liveStreak?: LiveStreakBadgeData;
  profile?: {
    display_name: string;
    handle: string;
    circle_id: string;
    notifications_enabled: boolean;
    quiet_hours_start: string;
    quiet_hours_end: string;
  } | null;
};

type TimelineResponse = {
  id: string;
  authorId: string;
  authorName: string;
  authorAvatarUrl?: string | null;
  authorStreak?: LiveStreakBadgeData;
  body: string;
  createdAt: string;
};

type TimelinePost = {
  id: string;
  kind: "photo" | "checkin";
  caption: string;
  audience: "all_friends" | "close_circle";
  createdAt: string;
  responses: TimelineResponse[];
};

type TimelinePayload = {
  authenticated: boolean;
  userId?: string;
  avatarUrl?: string | null;
  profile?: {
    display_name: string;
    handle: string;
  } | null;
  liveStreaks?: Record<string, LiveStreakBadgeData>;
  posts?: TimelinePost[];
};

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
  invites?: InviteRow[];
  friends?: FriendRow[];
  pendingIntroductions?: PendingIntro[];
  liveStreaks?: Record<string, LiveStreakBadgeData>;
};

const emptySubscribe = () => () => {};

function urlBase64ToUint8Array(base64String: string) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

async function compressAvatarFile(file: File): Promise<File> {
  const bitmap = await createImageBitmap(file);
  try {
    const size = 256;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;

    const minSide = Math.min(bitmap.width, bitmap.height);
    const sx = (bitmap.width - minSide) / 2;
    const sy = (bitmap.height - minSide) / 2;
    ctx.drawImage(bitmap, sx, sy, minSide, minSide, 0, 0, size, size);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.84)
    );
    if (!blob) return file;
    return new File([blob], "avatar.jpg", { type: "image/jpeg" });
  } finally {
    bitmap.close();
  }
}

function formatPostDate(iso: string) {
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso));
}

function ProfilePageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const requestedTab =
    searchParams.get("tab") === "circle" ? "circle" : "timeline";
  const [tabOverride, setTabOverride] = useState<"timeline" | "circle" | null>(
    null
  );
  const activeTab = tabOverride ?? requestedTab;

  const { hydrateStreaks, setLiveStreak } = useLiveStreaks();

  const initialTheme = useSyncExternalStore(
    emptySubscribe,
    getStoredTheme,
    (): ThemePreference => "light"
  );
  const [themeOverride, setThemeOverride] = useState<ThemePreference | null>(
    null
  );
  const theme = themeOverride ?? initialTheme;

  const initialMuted = useSyncExternalStore(
    emptySubscribe,
    isSoundMuted,
    () => false
  );
  const [mutedOverride, setMutedOverride] = useState<boolean | null>(null);
  const soundMuted = mutedOverride ?? initialMuted;

  // Cached initial snapshots for 0ms renders
  const cachedAccount = getCached<AccountPayload>("account");
  const cachedTimeline = getCached<TimelinePayload>("timeline");
  const cachedCircle = getCached<CirclePayload>("circle");

  const [loading, setLoading] = useState(!cachedAccount);
  const [authenticated, setAuthenticated] = useState(
    Boolean(cachedAccount?.authenticated)
  );
  const [userId, setUserId] = useState<string | null>(
    cachedAccount?.userId ?? null
  );
  const [initialStreak, setInitialStreak] = useState<
    LiveStreakBadgeData | undefined
  >(cachedAccount?.liveStreak);
  const [email, setEmail] = useState(cachedAccount?.email ?? "");
  const [avatarUrl, setAvatarUrl] = useState<string | null>(
    cachedAccount?.avatarUrl ?? null
  );
  const [displayName, setDisplayName] = useState(
    cachedAccount?.profile?.display_name ?? ""
  );
  const [handle, setHandle] = useState(cachedAccount?.profile?.handle ?? "");
  const [quietStart, setQuietStart] = useState(
    (cachedAccount?.profile?.quiet_hours_start ?? "22:00").slice(0, 5)
  );
  const [quietEnd, setQuietEnd] = useState(
    (cachedAccount?.profile?.quiet_hours_end ?? "07:00").slice(0, 5)
  );
  const [notificationsOn, setNotificationsOn] = useState(
    cachedAccount?.profile?.notifications_enabled ?? true
  );

  // Timeline state
  const [posts, setPosts] = useState<TimelinePost[]>(
    cachedTimeline?.posts ?? []
  );
  const [deletingPostId, setDeletingPostId] = useState<string | null>(null);
  const [timelineError, setTimelineError] = useState<string | null>(null);

  // Circle state
  const [remainingInvites, setRemainingInvites] = useState(
    cachedCircle?.freeInvitesRemaining ?? 50
  );
  const [invites, setInvites] = useState<InviteRow[]>(
    cachedCircle?.invites ?? []
  );
  const [friends, setFriends] = useState<FriendRow[]>(
    cachedCircle?.friends ?? []
  );
  const [pendingIntros, setPendingIntros] = useState<PendingIntro[]>(
    cachedCircle?.pendingIntroductions ?? []
  );
  const [creatingInvite, setCreatingInvite] = useState(false);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [circleError, setCircleError] = useState<string | null>(null);
  const [circleNotice, setCircleNotice] = useState<string | null>(null);
  const [respondingId, setRespondingId] = useState<string | null>(null);

  // Modals / Drawers
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [introOpen, setIntroOpen] = useState(false);

  // Settings / Edit action states
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [pushStatus, setPushStatus] = useState<
    "idle" | "enabled" | "unsupported" | "needs_vapid" | "denied"
  >("idle");
  const [pushBusy, setPushBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const live = useLiveStreak(userId, initialStreak);

  const loadCircleOnly = useCallback(async () => {
    const res = await fetch("/api/circle", { cache: "no-store" });
    const data = (await res.json()) as CirclePayload;
    if (!data.authenticated) return;
    setCached("circle", data);
    setRemainingInvites(data.freeInvitesRemaining ?? 0);
    setInvites(data.invites ?? []);
    setFriends(data.friends ?? []);
    setPendingIntros(data.pendingIntroductions ?? []);
    if (data.liveStreaks) {
      hydrateStreaks(data.liveStreaks);
    }
  }, [hydrateStreaks]);

  const loadAll = useCallback(async () => {
    try {
      const accountReq = fetch("/api/account", { cache: "no-store" });
      const timelineReq = fetch("/api/timeline", { cache: "no-store" });
      const circleReq = fetch("/api/circle", { cache: "no-store" });

      await Promise.resolve();
      const persistedAcc = readPersistedCache<AccountPayload>("account");
      const persistedTime = readPersistedCache<TimelinePayload>("timeline");
      const persistedCirc = readPersistedCache<CirclePayload>("circle");

      if (persistedAcc?.authenticated) {
        setAuthenticated(true);
        setUserId(persistedAcc.userId ?? null);
        setEmail(persistedAcc.email ?? "");
        setAvatarUrl(persistedAcc.avatarUrl ?? null);
        if (persistedAcc.userId && persistedAcc.liveStreak) {
          setInitialStreak(persistedAcc.liveStreak);
          setLiveStreak(persistedAcc.userId, persistedAcc.liveStreak);
        }
        if (persistedAcc.profile) {
          setDisplayName(persistedAcc.profile.display_name);
          setHandle(persistedAcc.profile.handle);
          setNotificationsOn(persistedAcc.profile.notifications_enabled);
          setQuietStart(
            (persistedAcc.profile.quiet_hours_start ?? "22:00").slice(0, 5)
          );
          setQuietEnd(
            (persistedAcc.profile.quiet_hours_end ?? "07:00").slice(0, 5)
          );
        }
        setLoading(false);
      }
      if (persistedTime?.authenticated) {
        setPosts(persistedTime.posts ?? []);
      }
      if (persistedCirc?.authenticated) {
        setRemainingInvites(persistedCirc.freeInvitesRemaining ?? 0);
        setInvites(persistedCirc.invites ?? []);
        setFriends(persistedCirc.friends ?? []);
        setPendingIntros(persistedCirc.pendingIntroductions ?? []);
      }

      const [accRes, timeRes, circRes] = await Promise.all([
        accountReq,
        timelineReq,
        circleReq,
      ]);

      const [accData, timeData, circData] = (await Promise.all([
        accRes.json(),
        timeRes.json(),
        circRes.json(),
      ])) as [AccountPayload, TimelinePayload, CirclePayload];

      if (!accData.authenticated) {
        setAuthenticated(false);
        setLoading(false);
        return;
      }

      setCached("account", accData);
      setAuthenticated(true);
      triggerFirstTimeTourIfNeeded();
      setUserId(accData.userId ?? null);
      setEmail(accData.email ?? "");
      setAvatarUrl(accData.avatarUrl ?? null);
      if (accData.userId && accData.liveStreak) {
        setInitialStreak(accData.liveStreak);
        setLiveStreak(accData.userId, accData.liveStreak);
      }
      if (accData.profile) {
        setDisplayName(accData.profile.display_name);
        setHandle(accData.profile.handle);
        setNotificationsOn(accData.profile.notifications_enabled);
        setQuietStart(
          (accData.profile.quiet_hours_start ?? "22:00").slice(0, 5)
        );
        setQuietEnd((accData.profile.quiet_hours_end ?? "07:00").slice(0, 5));
      }

      if (timeData.authenticated) {
        setCached("timeline", timeData);
        setPosts(timeData.posts ?? []);
        if (timeData.liveStreaks) {
          hydrateStreaks(timeData.liveStreaks);
        }
      }

      if (circData.authenticated) {
        setCached("circle", circData);
        setRemainingInvites(circData.freeInvitesRemaining ?? 0);
        setInvites(circData.invites ?? []);
        setFriends(circData.friends ?? []);
        setPendingIntros(circData.pendingIntroductions ?? []);
        if (circData.liveStreaks) {
          hydrateStreaks(circData.liveStreaks);
        }
      }
    } finally {
      setLoading(false);
    }
  }, [hydrateStreaks, setLiveStreak]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (theme !== "system") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => applyTheme("system");
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [theme]);

  // --- Settings handlers ---
  function handleThemeSelect(next: ThemePreference) {
    setThemeOverride(next);
    setThemePreference(next);
  }

  function handleToggleSound() {
    const nextMuted = !soundMuted;
    setMutedOverride(nextMuted);
    setSoundMuted(nextMuted);
    if (!nextMuted) playHabitPop();
  }

  async function handleEnablePush() {
    const vapidKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
    if (!vapidKey) {
      setPushStatus("needs_vapid");
      return;
    }
    if (
      typeof window === "undefined" ||
      !("serviceWorker" in navigator) ||
      !("PushManager" in window)
    ) {
      setPushStatus("unsupported");
      return;
    }

    setPushBusy(true);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setPushStatus("denied");
        return;
      }

      const reg = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
      const existing = await reg.pushManager.getSubscription();
      const sub =
        existing ??
        (await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(vapidKey),
        }));

      const res = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(sub.toJSON()),
      });
      if (res.ok) setPushStatus("enabled");
    } finally {
      setPushBusy(false);
    }
  }

  async function savePreferences(next: {
    notificationsEnabled?: boolean;
    quietHoursStart?: string;
    quietHoursEnd?: string;
  }) {
    setSavedNotice(null);
    const res = await fetch("/api/account", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(next),
    });
    if (res.ok) {
      setSavedNotice("Saved");
      setTimeout(() => setSavedNotice(null), 1500);
    }
  }

  // --- Avatar / Edit profile handlers ---
  async function handleAvatarChange(
    e: React.ChangeEvent<HTMLInputElement>
  ) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !userId) return;

    setAvatarError(null);
    setAvatarBusy(true);
    const previewUrl = URL.createObjectURL(file);
    const previousUrl = avatarUrl;
    setAvatarUrl(previewUrl);
    setLocalAvatarOverride(userId, previewUrl);

    try {
      let uploadFile = file;
      try {
        uploadFile = await compressAvatarFile(file);
      } catch {
        // Fallback to original file if needed
      }

      const formData = new FormData();
      formData.append("file", uploadFile);

      const res = await fetch("/api/account/avatar", {
        method: "POST",
        body: formData,
      });
      const data = (await res.json()) as {
        ok?: boolean;
        avatarUrl?: string;
        error?: string;
      };

      if (!res.ok || !data.avatarUrl) {
        setAvatarUrl(previousUrl);
        setLocalAvatarOverride(userId, previousUrl);
        setAvatarError(data.error || "Could not upload photo.");
        return;
      }

      setAvatarUrl(data.avatarUrl);
      setLocalAvatarOverride(userId, data.avatarUrl);
      deleteCached(["account", "feed", "circle", "timeline", "today"]);
    } catch {
      setAvatarUrl(previousUrl);
      setLocalAvatarOverride(userId, previousUrl);
      setAvatarError("Network error while uploading photo.");
    } finally {
      URL.revokeObjectURL(previewUrl);
      setAvatarBusy(false);
    }
  }

  async function handleRemoveAvatar() {
    if (!userId || !avatarUrl) return;
    setAvatarError(null);
    setAvatarBusy(true);
    const previousUrl = avatarUrl;
    setAvatarUrl(null);
    setLocalAvatarOverride(userId, null);

    try {
      const res = await fetch("/api/account/avatar", { method: "DELETE" });
      if (!res.ok) {
        setAvatarUrl(previousUrl);
        setLocalAvatarOverride(userId, previousUrl);
        setAvatarError("Could not remove photo.");
        return;
      }
      deleteCached(["account", "feed", "circle", "timeline", "today"]);
    } catch {
      setAvatarUrl(previousUrl);
      setLocalAvatarOverride(userId, previousUrl);
      setAvatarError("Network error while removing photo.");
    } finally {
      setAvatarBusy(false);
    }
  }

  // --- Timeline handlers ---
  async function handleDeletePost(postId: string) {
    const confirmed = window.confirm("Delete this post?");
    if (!confirmed) return;

    setTimelineError(null);
    setDeletingPostId(postId);
    try {
      const res = await fetch(`/api/posts/${postId}`, { method: "DELETE" });
      if (res.ok) {
        setPosts((prev) => prev.filter((p) => p.id !== postId));
        deleteCached(["feed", "timeline"]);
      } else {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setTimelineError(data.error || "Could not delete post.");
      }
    } catch {
      setTimelineError("Network error while deleting post.");
    } finally {
      setDeletingPostId(null);
    }
  }

  // --- Circle handlers ---
  async function createInvite() {
    setCircleError(null);
    setCreatingInvite(true);
    try {
      const res = await fetch("/api/invites", { method: "POST" });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setCircleError(data.error || "Could not create invite.");
      } else {
        await loadCircleOnly();
      }
    } finally {
      setCreatingInvite(false);
    }
  }

  async function revokeInvite(inviteId: string) {
    setCircleError(null);
    const res = await fetch(`/api/invites/${inviteId}`, { method: "DELETE" });
    if (res.ok) await loadCircleOnly();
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
      if (res.ok) await loadCircleOnly();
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
    if (!res.ok) await loadCircleOnly();
  }

  async function blockFriend(friend: FriendRow) {
    const confirmed = window.confirm(
      `Block ${friend.displayName}? They will lose access to your posts and live streak.`
    );
    if (!confirmed) return;

    const res = await fetch(`/api/connections/${friend.id}`, {
      method: "PATCH",
    });
    if (res.ok) await loadCircleOnly();
  }

  async function handleLogout() {
    clearClientCache();
    clearLocalAvatarOverrides();
    resetPrewarmFlag();
    resetTourSessionCheck();
    await fetch("/api/auth/logout", { method: "POST" });
    setSettingsOpen(false);
    setAuthenticated(false);
    router.refresh();
  }

  async function handleDeleteAccount() {
    const confirmed = window.confirm(
      "Permanently delete your Grid account, posts, and logs? This cannot be undone."
    );
    if (!confirmed) return;

    setDeleting(true);
    const res = await fetch("/api/account", { method: "DELETE" });
    if (res.ok) {
      clearClientCache();
      clearLocalAvatarOverrides();
      resetPrewarmFlag();
      resetTourSessionCheck();
      setSettingsOpen(false);
      setAuthenticated(false);
      router.push("/");
      router.refresh();
    } else {
      setDeleting(false);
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
      {/* Instagram-Style Top Bar: @handle + Settings icon */}
      <header className="sticky top-0 z-30 bg-background/85 backdrop-blur-xl border-b border-border/70 px-5 pt-safe pb-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <h1 className="text-lg font-bold tracking-[-0.03em] truncate">
            {handle ? `@${handle}` : "Profile"}
          </h1>
          <StreakPill
            streak={live.currentStreak}
            todayStatus={live.todayStatus}
            size="sm"
          />
        </div>

        <button
          type="button"
          onClick={() => setSettingsOpen(true)}
          aria-label="Settings"
          title="Settings"
          className="w-9 h-9 rounded-full border border-border bg-surface text-foreground flex items-center justify-center hover:border-grid-blue/50 active:scale-95 transition shrink-0"
        >
          <Settings className="w-4 h-4" />
        </button>
      </header>

      {/* Instagram-Style Profile Hero */}
      <section className="px-5 pt-5 pb-4 space-y-4">
        <div className="flex items-center gap-5">
          <button
            type="button"
            onClick={() => setEditOpen(true)}
            aria-label="Edit profile"
            className="shrink-0 rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-grid-blue"
          >
            <MemberAvatar
              seed={userId}
              name={displayName || "Member"}
              avatarUrl={avatarUrl}
              size="lg"
              className="w-20 h-20 text-xl ring-2 ring-border"
            />
          </button>

          {/* 3-Column Stats (Posts · Circle · Streak) */}
          <div className="flex-1 grid grid-cols-3 text-center">
            <button
              type="button"
              onClick={() => setTabOverride("timeline")}
              className="py-1 rounded-xl hover:bg-surface-muted/60 transition"
            >
              <p className="font-mono text-lg font-bold leading-none text-foreground">
                {posts.length}
              </p>
              <p className="text-[11px] text-muted mt-1">Posts</p>
            </button>
            <button
              type="button"
              onClick={() => setTabOverride("circle")}
              className="py-1 rounded-xl hover:bg-surface-muted/60 transition"
            >
              <p className="font-mono text-lg font-bold leading-none text-foreground">
                {friends.length}
              </p>
              <p className="text-[11px] text-muted mt-1">Circle</p>
            </button>
            <Link
              href="/today"
              className="py-1 rounded-xl hover:bg-surface-muted/60 transition block"
            >
              <p className="font-mono text-lg font-bold leading-none text-grid-blue">
                {live.currentStreak}d
              </p>
              <p className="text-[11px] text-muted mt-1">Streak</p>
            </Link>
          </div>
        </div>

        {/* Name & Bio Meta */}
        <div className="space-y-0.5">
          <p className="text-[15px] font-bold tracking-tight text-foreground">
            {displayName || "Member"}
          </p>
          <p className="text-xs text-muted font-mono truncate">{email}</p>
        </div>

        {/* Instagram-Style 2-Button Action Row */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setEditOpen(true)}
            className="duo-btn-outline py-2 text-xs text-center"
          >
            Edit profile
          </button>
          <Link
            href={
              handle || userId
                ? `/u/${encodeURIComponent(handle || userId || "")}`
                : "/today"
            }
            className="duo-btn-outline py-2 text-xs text-center"
          >
            View full stats
          </Link>
        </div>
      </section>

      {/* Instagram-Style Underline Sub-Tabs: Timeline | Circle */}
      <div className="border-y border-border bg-surface/60 grid grid-cols-2">
        {(
          [
            {
              id: "timeline" as const,
              label: "Timeline",
              Icon: TimelineNavIcon,
              badge: posts.length,
            },
            {
              id: "circle" as const,
              label: "Circle",
              Icon: CircleNavIcon,
              badge: pendingIntros.length > 0 ? pendingIntros.length : friends.length,
              highlightBadge: pendingIntros.length > 0,
            },
          ] as const
        ).map(({ id, label, Icon, badge, ...rest }) => {
          const active = activeTab === id;
          const highlight = "highlightBadge" in rest && rest.highlightBadge;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setTabOverride(id)}
              className={`relative py-3 flex items-center justify-center gap-2 text-xs font-semibold transition-colors ${
                active
                  ? "text-grid-blue"
                  : "text-muted hover:text-foreground"
              }`}
            >
              <Icon active={active} className="w-[18px] h-[18px]" />
              <span>{label}</span>
              <span
                className={`font-mono text-[10px] px-1.5 py-0.5 rounded-full leading-none ${
                  highlight
                    ? "bg-grid-blue text-white"
                    : active
                      ? "bg-grid-blue-soft text-grid-blue"
                      : "bg-surface-muted text-muted"
                }`}
              >
                {badge}
              </span>
              {active && (
                <motion.span
                  layoutId="profile-subtab-underline"
                  transition={GRID_SPRING}
                  className="absolute bottom-0 left-4 right-4 h-[2.5px] rounded-full bg-grid-blue"
                />
              )}
            </button>
          );
        })}
      </div>

      {/* Tab Body */}
      <div className="px-4 py-4 space-y-5">
        {/* === TIMELINE TAB === */}
        {activeTab === "timeline" && (
          <section className="space-y-4">
            {timelineError && (
              <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl p-3">
                {timelineError}
              </p>
            )}

            {posts.length === 0 ? (
              <div className="club-panel p-8 text-center space-y-1.5">
                <p className="text-sm font-semibold">No posts yet</p>
                <p className="text-xs text-muted">
                  Your posts and shared check-ins will log here chronologically.
                </p>
              </div>
            ) : (
              <div className="relative pl-5 space-y-3.5 before:content-[''] before:absolute before:left-[6px] before:top-3 before:bottom-3 before:w-px before:bg-border">
                {posts.map((post) => (
                  <article
                    key={post.id}
                    className="relative club-panel p-4 space-y-2.5"
                  >
                    <span
                      aria-hidden="true"
                      className="absolute -left-[18px] top-5 w-2.5 h-2.5 rounded-full bg-grid-blue ring-4 ring-background"
                    />

                    <div className="flex items-center justify-between gap-2">
                      <time className="font-mono text-[11px] text-muted">
                        {formatPostDate(post.createdAt)}
                      </time>
                      <button
                        type="button"
                        disabled={deletingPostId === post.id}
                        onClick={() => void handleDeletePost(post.id)}
                        aria-label="Delete post"
                        className="p-1 text-muted hover:text-red-500 disabled:opacity-40 rounded-lg transition"
                      >
                        {deletingPostId === post.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>

                    {post.caption && (
                      <p className="text-[15px] font-medium leading-relaxed text-foreground whitespace-pre-wrap">
                        {post.caption}
                      </p>
                    )}

                    {post.responses.length > 0 && (
                      <div className="pt-2.5 border-t border-border space-y-2">
                        {post.responses.map((r) => (
                          <div
                            key={r.id}
                            className="text-xs leading-relaxed flex items-start gap-2"
                          >
                            <Link
                              href={`/u/${encodeURIComponent(r.authorId)}`}
                              className="shrink-0 mt-0.5"
                            >
                              <MemberAvatar
                                seed={r.authorId}
                                name={r.authorName}
                                avatarUrl={r.authorAvatarUrl}
                                size="xs"
                              />
                            </Link>
                            <div className="min-w-0">
                              <Link
                                href={`/u/${encodeURIComponent(r.authorId)}`}
                                className="hover:underline"
                              >
                                <UserIdentity
                                  userId={r.authorId}
                                  name={r.authorName}
                                  initialStreak={r.authorStreak}
                                  size="xs"
                                  inline
                                  className="mr-1.5"
                                />
                              </Link>
                              <span className="text-foreground/85">
                                {r.body}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </article>
                ))}
              </div>
            )}
          </section>
        )}

        {/* === CIRCLE TAB === */}
        {activeTab === "circle" && (
          <div className="space-y-5">
            {circleNotice && (
              <div className="flex items-center justify-between gap-2 text-xs text-grid-blue bg-grid-blue-soft rounded-xl px-3.5 py-2.5 font-medium">
                <span>{circleNotice}</span>
                <button
                  type="button"
                  onClick={() => setCircleNotice(null)}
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

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void createInvite()}
                  disabled={creatingInvite || remainingInvites <= 0}
                  className="duo-btn-blue flex-1 py-2.5 text-xs inline-flex items-center justify-center gap-1.5 disabled:opacity-40"
                >
                  {creatingInvite ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <UserPlus className="w-3.5 h-3.5" />
                  )}
                  Create invite link
                </button>
                {friends.length >= 2 && (
                  <button
                    type="button"
                    onClick={() => setIntroOpen(true)}
                    className="px-3.5 py-2.5 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-semibold text-white inline-flex items-center gap-1.5 active:scale-95 transition"
                  >
                    <Handshake className="w-3.5 h-3.5 text-[#60a5fa]" />
                    Introduce
                  </button>
                )}
              </div>

              {circleError && (
                <p className="text-xs text-red-300 bg-red-950/60 border border-red-800/60 rounded-xl p-2.5">
                  {circleError}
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
        )}
      </div>

      {/* Modals & Drawers */}
      <SettingsSheet
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        theme={theme}
        onThemeSelect={handleThemeSelect}
        soundMuted={soundMuted}
        onToggleSound={handleToggleSound}
        pushStatus={pushStatus}
        pushBusy={pushBusy}
        onEnablePush={() => void handleEnablePush()}
        notificationsOn={notificationsOn}
        quietStart={quietStart}
        quietEnd={quietEnd}
        savedNotice={savedNotice}
        onToggleNotifications={() => {
          const next = !notificationsOn;
          setNotificationsOn(next);
          void savePreferences({ notificationsEnabled: next });
        }}
        onQuietStartChange={(val) => {
          setQuietStart(val);
          void savePreferences({ quietHoursStart: val });
        }}
        onQuietEndChange={(val) => {
          setQuietEnd(val);
          void savePreferences({ quietHoursEnd: val });
        }}
        onLogout={() => void handleLogout()}
        deleting={deleting}
        onDeleteAccount={() => void handleDeleteAccount()}
      />

      <EditProfileSheet
        key={editOpen ? `edit-${displayName}-${handle}` : "edit-closed"}
        open={editOpen}
        onClose={() => setEditOpen(false)}
        userId={userId}
        avatarUrl={avatarUrl}
        avatarBusy={avatarBusy}
        avatarError={avatarError}
        onAvatarFileChange={(e) => void handleAvatarChange(e)}
        onRemoveAvatar={() => void handleRemoveAvatar()}
        initialDisplayName={displayName}
        initialHandle={handle}
        onSaved={(next) => {
          setDisplayName(next.displayName);
          setHandle(next.handle);
          deleteCached(["account", "feed", "circle", "timeline"]);
        }}
      />

      <IntroduceFriendsModal
        open={introOpen}
        onClose={() => setIntroOpen(false)}
        friends={friends}
        onSuccess={(msg) => setCircleNotice(msg)}
      />
    </div>
  );
}

export default function ProfilePage() {
  return (
    <Suspense
      fallback={
        <div className="flex-1 flex items-center justify-center py-20 text-xs text-muted gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-grid-blue" />
          Loading...
        </div>
      }
    >
      <ProfilePageContent />
    </Suspense>
  );
}

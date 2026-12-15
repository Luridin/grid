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
  BarChart3,
  Check,
  Loader2,
  Pencil,
  Settings,
  Trash2,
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
import { TimelineNavIcon } from "@/components/NavIcons";
import { GridLogo } from "@/components/GridLogo";
import { PersonalAnalyticsPanel } from "@/components/PersonalAnalyticsPanel";
import { ConfirmSheet } from "@/components/ConfirmSheet";
import { ProfileSkeleton } from "@/components/GridSkeletons";
import {
  EditProfileSheet,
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
  statusText?: string;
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

type CirclePayload = {
  authenticated: boolean;
  friends?: { id: string }[];
  pendingIntroductions?: { id: string }[];
};

const emptySubscribe = () => () => {};

function getLocalIsoDate() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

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
    searchParams.get("tab") === "analytics" ? "analytics" : "timeline";
  const [tabOverride, setTabOverride] = useState<
    "timeline" | "analytics" | null
  >(null);
  const activeTab = tabOverride ?? requestedTab;

  function selectProfileTab(nextTab: "timeline" | "analytics") {
    setTabOverride(nextTab);
    const nextHref =
      nextTab === "analytics" ? "/account?tab=analytics" : "/account";
    router.replace(nextHref, { scroll: false });
  }

  const { hydrateStreaks, setLiveStreak } = useLiveStreaks();

  const localDate = useSyncExternalStore(
    emptySubscribe,
    getLocalIsoDate,
    () => ""
  );

  const initialTheme = useSyncExternalStore(
    emptySubscribe,
    getStoredTheme,
    (): ThemePreference => "dark"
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
  const [statusText, setStatusText] = useState(cachedAccount?.statusText ?? "");
  const [editingStatus, setEditingStatus] = useState(false);
  const [statusDraft, setStatusDraft] = useState("");
  const [savingStatus, setSavingStatus] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);

  const [quietStart, setQuietStart] = useState(
    (cachedAccount?.profile?.quiet_hours_start ?? "22:00").slice(0, 5)
  );
  const [quietEnd, setQuietEnd] = useState(
    (cachedAccount?.profile?.quiet_hours_end ?? "07:00").slice(0, 5)
  );
  const [notificationsOn, setNotificationsOn] = useState(
    cachedAccount?.profile?.notifications_enabled ?? true
  );

  const [posts, setPosts] = useState<TimelinePost[]>(
    cachedTimeline?.posts ?? []
  );
  const [deletingPostId, setDeletingPostId] = useState<string | null>(null);
  const [confirmDeletePostId, setConfirmDeletePostId] = useState<string | null>(
    null
  );
  const [confirmDeleteAccountOpen, setConfirmDeleteAccountOpen] =
    useState(false);
  const [timelineError, setTimelineError] = useState<string | null>(null);

  const [friendsCount, setFriendsCount] = useState(
    cachedCircle?.friends?.length ?? 0
  );
  const [pendingIntroCount, setPendingIntroCount] = useState(
    cachedCircle?.pendingIntroductions?.length ?? 0
  );

  // Modals / Drawers
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);

  // Settings / Edit states
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [pushStatus, setPushStatus] = useState<
    "idle" | "enabled" | "unsupported" | "needs_vapid" | "denied"
  >("idle");
  const [pushBusy, setPushBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const live = useLiveStreak(userId, initialStreak);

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
        setStatusText(persistedAcc.statusText ?? "");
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
        setFriendsCount(persistedCirc.friends?.length ?? 0);
        setPendingIntroCount(persistedCirc.pendingIntroductions?.length ?? 0);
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
      setStatusText(accData.statusText ?? "");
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
        setFriendsCount(circData.friends?.length ?? 0);
        setPendingIntroCount(circData.pendingIntroductions?.length ?? 0);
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

  // --- Inline Status Save ---
  async function handleSaveStatus() {
    setStatusError(null);
    setSavingStatus(true);
    const trimmed = statusDraft.trim().slice(0, 200);
    try {
      const res = await fetch("/api/account", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ statusText: trimmed }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        statusText?: string;
      };
      if (!res.ok) {
        setStatusError(data.error || "Could not save status.");
        return;
      }
      setStatusText(data.statusText ?? trimmed);
      setEditingStatus(false);
      deleteCached(["account"]);
    } catch {
      setStatusError("Network error while saving status.");
    } finally {
      setSavingStatus(false);
    }
  }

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

  // --- Avatar handlers ---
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

  // --- Timeline delete ---
  async function handleDeletePost(postId: string) {
    setTimelineError(null);
    setDeletingPostId(postId);
    try {
      const res = await fetch(`/api/posts/${postId}`, { method: "DELETE" });
      if (res.ok) {
        setPosts((prev) => prev.filter((p) => p.id !== postId));
        setConfirmDeletePostId(null);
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
    setDeleting(true);
    const res = await fetch("/api/account", { method: "DELETE" });
    if (res.ok) {
      clearClientCache();
      clearLocalAvatarOverrides();
      resetPrewarmFlag();
      resetTourSessionCheck();
      setConfirmDeleteAccountOpen(false);
      setSettingsOpen(false);
      setAuthenticated(false);
      router.push("/");
      router.refresh();
    } else {
      setDeleting(false);
    }
  }

  if (loading) {
    return <ProfileSkeleton />;
  }

  if (!authenticated) {
    return <AuthGate />;
  }

  return (
    <div className="flex flex-col">
      {/* Clean Top Bar: GRID brand mark + Settings button with text */}
      <header className="sticky top-0 z-30 bg-background/85 backdrop-blur-xl border-b border-border/70 px-5 pt-safe pb-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <GridLogo className="w-[18px] h-6 text-foreground" />
          <h1 className="text-xl font-bold tracking-[-0.04em]">GRID</h1>
        </div>

        <button
          type="button"
          onClick={() => setSettingsOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-1.5 text-xs font-semibold text-foreground hover:border-grid-blue/50 active:scale-95 transition shrink-0"
        >
          <Settings className="w-3.5 h-3.5 text-grid-blue" />
          <span>Settings</span>
        </button>
      </header>

      {/* Instagram-Style Profile Hero */}
      <section className="px-5 pt-5 pb-4 space-y-3.5">
        <div className="flex items-center gap-5">
          <MemberAvatar
            seed={userId}
            name={displayName || "Member"}
            handle={handle}
            avatarUrl={avatarUrl}
            size="lg"
            isOwnAccountHero
            className="w-20 h-20 text-xl ring-2 ring-border hover:ring-grid-blue transition"
          />

          {/* 3-Column Stats: Posts · Circle (links to /circle) · Streak */}
          <div className="flex-1 grid grid-cols-3 text-center">
            <button
              type="button"
              onClick={() => selectProfileTab("timeline")}
              className="py-1 rounded-xl hover:bg-surface-muted/60 transition"
            >
              <p className="font-mono text-lg font-bold leading-none text-foreground">
                {posts.length}
              </p>
              <p className="text-[11px] text-muted mt-1">Posts</p>
            </button>

            <Link
              href="/circle"
              className="relative py-1 rounded-xl hover:bg-surface-muted/60 transition block"
            >
              <p className="font-mono text-lg font-bold leading-none text-foreground">
                {friendsCount}
              </p>
              <p className="text-[11px] text-muted mt-1 inline-flex items-center gap-1">
                <span>Circle</span>
                {pendingIntroCount > 0 && (
                  <span className="w-1.5 h-1.5 rounded-full bg-grid-blue inline-block" />
                )}
              </p>
            </Link>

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

        {/* Name + Live Streak Pill + @handle directly below */}
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <p className="text-base font-bold tracking-tight text-foreground truncate">
              {displayName || "Member"}
            </p>
            <StreakPill
              streak={live.currentStreak}
              todayStatus={live.todayStatus}
              size="sm"
            />
          </div>
          {handle && (
            <p className="text-xs font-mono text-muted">@{handle}</p>
          )}
        </div>

        {/* Editable Custom Status (max 200 chars) */}
        <div className="pt-0.5">
          {editingStatus ? (
            <div className="rounded-2xl border border-grid-blue/40 bg-surface p-3 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted">
                  Status
                </span>
                <span className="font-mono text-[10px] text-muted tabular-nums">
                  {statusDraft.length}/200
                </span>
              </div>
              <textarea
                rows={3}
                maxLength={200}
                autoFocus
                value={statusDraft}
                onChange={(e) => setStatusDraft(e.target.value.slice(0, 200))}
                placeholder="What are you focused on right now?"
                className="w-full bg-transparent text-base leading-relaxed text-foreground placeholder:text-muted resize-none focus:outline-none"
              />
              {statusError && (
                <p className="text-[11px] text-red-600 dark:text-red-400">
                  {statusError}
                </p>
              )}
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={savingStatus}
                  onClick={() => {
                    setEditingStatus(false);
                    setStatusError(null);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium text-muted hover:text-foreground transition"
                >
                  <X className="w-3 h-3" />
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={savingStatus}
                  onClick={() => void handleSaveStatus()}
                  className="duo-btn-blue px-3 py-1 text-xs inline-flex items-center gap-1 disabled:opacity-50"
                >
                  {savingStatus ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Check className="w-3 h-3" />
                  )}
                  Save
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                setStatusDraft(statusText);
                setStatusError(null);
                setEditingStatus(true);
              }}
              className="w-full text-left group rounded-2xl border border-border/80 bg-surface/70 hover:border-grid-blue/40 px-3.5 py-2.5 flex items-start justify-between gap-2.5 transition"
            >
              <div className="min-w-0 space-y-0.5">
                <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted">
                  Status
                </p>
                {statusText ? (
                  <p className="text-xs text-foreground leading-relaxed whitespace-pre-wrap break-words">
                    {statusText}
                  </p>
                ) : (
                  <p className="text-xs text-muted">
                    Add a status (up to 200 characters)...
                  </p>
                )}
              </div>
              <Pencil className="w-3.5 h-3.5 text-muted group-hover:text-grid-blue shrink-0 mt-0.5 transition" />
            </button>
          )}
        </div>
      </section>

      {/* 2-Tab Underline Row: Timeline & Analytics only */}
      <div className="border-y border-border bg-surface/60 grid grid-cols-2">
        {(
          [
            {
              id: "timeline" as const,
              label: "Timeline",
              renderIcon: (active: boolean) => (
                <TimelineNavIcon active={active} className="w-[18px] h-[18px]" />
              ),
            },
            {
              id: "analytics" as const,
              label: "Analytics",
              renderIcon: () => <BarChart3 className="w-[18px] h-[18px]" />,
            },
          ] as const
        ).map(({ id, label, renderIcon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => selectProfileTab(id)}
              className={`relative py-3 flex items-center justify-center gap-2 text-xs font-semibold transition-colors ${
                active
                  ? "text-grid-blue"
                  : "text-muted hover:text-foreground"
              }`}
            >
              {renderIcon(active)}
              <span>{label}</span>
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

      {/* Tab Content */}
      <div className="px-4 py-4 space-y-5">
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
                        onClick={() => setConfirmDeletePostId(post.id)}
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

        {activeTab === "analytics" && (
          <PersonalAnalyticsPanel localDate={localDate} refreshKey={0} />
        )}
      </div>

      {/* Modals & Drawers */}
      <SettingsSheet
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        onOpenEditProfile={() => setEditOpen(true)}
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
        onDeleteAccount={() => setConfirmDeleteAccountOpen(true)}
      />

      <EditProfileSheet
        key={
          editOpen
            ? `edit-${displayName}-${handle}-${statusText}`
            : "edit-closed"
        }
        open={editOpen}
        onClose={() => setEditOpen(false)}
        userId={userId}
        email={email}
        avatarUrl={avatarUrl}
        avatarBusy={avatarBusy}
        avatarError={avatarError}
        onAvatarFileChange={(e) => void handleAvatarChange(e)}
        onRemoveAvatar={() => void handleRemoveAvatar()}
        initialDisplayName={displayName}
        initialHandle={handle}
        initialStatusText={statusText}
        onSaved={(next) => {
          setDisplayName(next.displayName);
          setHandle(next.handle);
          setStatusText(next.statusText);
          deleteCached(["account", "feed", "circle", "timeline"]);
        }}
      />
      <ConfirmSheet
        open={Boolean(confirmDeletePostId)}
        title="Delete this post?"
        description="This check-in and its comments will be permanently removed from your circle feed and timeline."
        confirmLabel="Delete post"
        busy={Boolean(
          confirmDeletePostId && deletingPostId === confirmDeletePostId
        )}
        onCancel={() => setConfirmDeletePostId(null)}
        onConfirm={() => {
          if (confirmDeletePostId) {
            return handleDeletePost(confirmDeletePostId);
          }
        }}
      />

      <ConfirmSheet
        open={confirmDeleteAccountOpen}
        title="Delete your Grid account?"
        description="This permanently deletes your profile, posts, connections, and habit history. This action cannot be undone."
        confirmLabel="Delete account"
        busy={deleting}
        onCancel={() => setConfirmDeleteAccountOpen(false)}
        onConfirm={() => handleDeleteAccount()}
      />
    </div>
  );
}

export default function ProfilePage() {
  return (
    <Suspense fallback={<ProfileSkeleton />}>
      <ProfilePageContent />
    </Suspense>
  );
}

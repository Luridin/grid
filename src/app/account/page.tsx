"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  Bell,
  BookOpen,
  Camera,
  ChevronDown,
  Compass,
  Download,
  Loader2,
  LogOut,
  Monitor,
  Moon,
  Play,
  Sun,
  Trash2,
  Volume2,
  VolumeX,
} from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";
import { AuthGate } from "@/components/AuthGate";
import { useLiveStreaks } from "@/components/LiveStreakProvider";
import { UserIdentity } from "@/components/UserIdentity";
import {
  clearLocalAvatarOverrides,
  MemberAvatar,
  setLocalAvatarOverride,
} from "@/components/MemberAvatar";
import {
  clearClientCache,
  deleteCached,
  getCached,
  readPersistedCache,
  setCached,
} from "@/lib/client-cache";
import { resetPrewarmFlag } from "@/lib/prefetch";
import {
  APP_GUIDELINES,
  resetTourSessionCheck,
  startGuidedTour,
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

export default function AccountPage() {
  const router = useRouter();
  const { setLiveStreak } = useLiveStreaks();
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

  const cached = getCached<AccountPayload>("account");
  const [loading, setLoading] = useState(!cached);
  const [authenticated, setAuthenticated] = useState(
    Boolean(cached?.authenticated)
  );
  const [userId, setUserId] = useState<string | null>(cached?.userId ?? null);
  const [initialStreak, setInitialStreak] = useState<
    LiveStreakBadgeData | undefined
  >(cached?.liveStreak);
  const [email, setEmail] = useState(cached?.email ?? "");
  const [avatarUrl, setAvatarUrl] = useState<string | null>(
    cached?.avatarUrl ?? null
  );
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [displayName, setDisplayName] = useState(
    cached?.profile?.display_name ?? ""
  );
  const [handle, setHandle] = useState(cached?.profile?.handle ?? "");
  const [quietStart, setQuietStart] = useState(
    (cached?.profile?.quiet_hours_start ?? "22:00").slice(0, 5)
  );
  const [quietEnd, setQuietEnd] = useState(
    (cached?.profile?.quiet_hours_end ?? "07:00").slice(0, 5)
  );
  const [notificationsOn, setNotificationsOn] = useState(
    cached?.profile?.notifications_enabled ?? true
  );
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [pushStatus, setPushStatus] = useState<
    "idle" | "enabled" | "unsupported" | "needs_vapid" | "denied"
  >("idle");
  const [pushBusy, setPushBusy] = useState(false);
  const [guidelinesOpen, setGuidelinesOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const loadAccount = useCallback(async () => {
    try {
      const req = fetch("/api/account", { cache: "no-store" });
      await Promise.resolve();
      const persisted = readPersistedCache<AccountPayload>("account");
      if (persisted?.authenticated) {
        setAuthenticated(true);
        setUserId(persisted.userId ?? null);
        setEmail(persisted.email ?? "");
        setAvatarUrl(persisted.avatarUrl ?? null);
        if (persisted.userId && persisted.liveStreak) {
          setInitialStreak(persisted.liveStreak);
          setLiveStreak(persisted.userId, persisted.liveStreak);
        }
        if (persisted.profile) {
          setDisplayName(persisted.profile.display_name);
          setHandle(persisted.profile.handle);
          setNotificationsOn(persisted.profile.notifications_enabled);
          setQuietStart(
            (persisted.profile.quiet_hours_start ?? "22:00").slice(0, 5)
          );
          setQuietEnd(
            (persisted.profile.quiet_hours_end ?? "07:00").slice(0, 5)
          );
        }
        setLoading(false);
      }

      const res = await req;
      const data = (await res.json()) as AccountPayload;
      if (!data.authenticated) {
        setAuthenticated(false);
        setLoading(false);
        return;
      }
      setCached("account", data);
      setAuthenticated(true);
      triggerFirstTimeTourIfNeeded();
      setUserId(data.userId ?? null);
      setEmail(data.email ?? "");
      setAvatarUrl(data.avatarUrl ?? null);
      if (data.userId && data.liveStreak) {
        setInitialStreak(data.liveStreak);
        setLiveStreak(data.userId, data.liveStreak);
      }
      if (data.profile) {
        setDisplayName(data.profile.display_name);
        setHandle(data.profile.handle);
        setNotificationsOn(data.profile.notifications_enabled);
        setQuietStart((data.profile.quiet_hours_start ?? "22:00").slice(0, 5));
        setQuietEnd((data.profile.quiet_hours_end ?? "07:00").slice(0, 5));
      }
    } finally {
      setLoading(false);
    }
  }, [setLiveStreak]);

  useEffect(() => {
    void loadAccount();
  }, [loadAccount]);

  useEffect(() => {
    if (theme !== "system") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => applyTheme("system");
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [theme]);

  function handleThemeSelect(next: ThemePreference) {
    setThemeOverride(next);
    setThemePreference(next);
  }

  function handleToggleSound() {
    const nextMuted = !soundMuted;
    setMutedOverride(nextMuted);
    setSoundMuted(nextMuted);
    if (!nextMuted) {
      playHabitPop();
    }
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
      if (res.ok) {
        setPushStatus("enabled");
      }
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
        // Fallback to original file if createImageBitmap fails on an exotic format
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

  async function handleLogout() {
    clearClientCache();
    clearLocalAvatarOverrides();
    resetPrewarmFlag();
    resetTourSessionCheck();
    await fetch("/api/auth/logout", { method: "POST" });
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

  return (
    <div className="flex flex-col">
      <header className="sticky top-0 z-30 bg-background/85 backdrop-blur-xl border-b border-border/70 px-5 pt-safe pb-3 flex items-center justify-between">
        <h1 className="text-xl font-bold tracking-[-0.03em]">Account</h1>
        <button
          type="button"
          onClick={() => void handleLogout()}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted hover:text-foreground transition"
        >
          <LogOut className="w-3.5 h-3.5" />
          Sign out
        </button>
      </header>

      <div className="px-4 py-4 space-y-5">
        {/* Obsidian Member Profile Card */}
        <section className="rounded-3xl bg-obsidian text-white bg-dot-grid-dark border border-white/10 p-5 shadow-[0_14px_32px_rgba(11,13,17,0.22)] space-y-3">
          <div className="flex items-center gap-3.5">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => void handleAvatarChange(e)}
              className="hidden"
            />
            <button
              type="button"
              disabled={avatarBusy}
              onClick={() => fileInputRef.current?.click()}
              aria-label={avatarUrl ? "Change profile photo" : "Add profile photo"}
              className="relative group shrink-0 rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-grid-blue disabled:opacity-60"
            >
              <MemberAvatar
                seed={userId}
                name={displayName || "Member"}
                avatarUrl={avatarUrl}
                size="lg"
                className="ring-2 ring-white/20 group-hover:ring-grid-blue transition"
              />
              <span className="absolute -bottom-0.5 -right-0.5 w-6 h-6 rounded-full bg-grid-blue text-white flex items-center justify-center ring-2 ring-obsidian shadow-xs">
                {avatarBusy ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <Camera className="w-3 h-3" />
                )}
              </span>
            </button>

            <div className="min-w-0 flex-1">
              <UserIdentity
                userId={userId}
                name={displayName || "Member"}
                initialStreak={initialStreak}
                size="md"
                className="[&_span:first-child]:text-white"
              />
              <p className="text-xs text-white/55 font-mono truncate mt-0.5">
                @{handle} · {email}
              </p>
              <div className="flex flex-wrap items-center gap-2 mt-2">
                <button
                  type="button"
                  disabled={avatarBusy}
                  onClick={() => fileInputRef.current?.click()}
                  className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-white/10 hover:bg-white/15 border border-white/15 text-white transition disabled:opacity-50"
                >
                  {avatarBusy
                    ? "Saving..."
                    : avatarUrl
                      ? "Change photo"
                      : "Add photo"}
                </button>
                {(handle || userId) && (
                  <Link
                    href={`/u/${encodeURIComponent(handle || userId || "")}`}
                    className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-grid-blue/25 hover:bg-grid-blue/35 border border-grid-blue/45 text-[#93c5fd] transition"
                  >
                    View profile
                  </Link>
                )}
                {avatarUrl && !avatarBusy && (
                  <button
                    type="button"
                    onClick={() => void handleRemoveAvatar()}
                    className="text-[11px] font-medium text-white/55 hover:text-white transition"
                  >
                    Remove
                  </button>
                )}
              </div>
            </div>
          </div>

          {avatarError && (
            <p className="text-xs text-red-300 bg-red-950/60 border border-red-800/60 rounded-xl px-3 py-2">
              {avatarError}
            </p>
          )}
        </section>

        {/* Grouped Preferences Panel */}
        <section className="space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted px-1">
            Preferences
          </p>

          <div className="club-panel divide-y divide-border overflow-hidden">
            {/* Theme */}
            <div className="p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold">Theme</span>
                <span className="text-xs text-muted capitalize">{theme}</span>
              </div>
              <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-surface-muted">
                {(
                  [
                    { id: "light", label: "Light", icon: Sun },
                    { id: "dark", label: "Dark", icon: Moon },
                    { id: "system", label: "Auto", icon: Monitor },
                  ] as const
                ).map(({ id, label, icon: Icon }) => {
                  const active = theme === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => handleThemeSelect(id)}
                      className={`py-1.5 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition ${
                        active
                          ? "bg-surface text-foreground shadow-xs"
                          : "text-muted hover:text-foreground"
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Sound Effects */}
            <div className="p-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                {soundMuted ? (
                  <VolumeX className="w-4 h-4 text-muted" />
                ) : (
                  <Volume2 className="w-4 h-4 text-grid-blue" />
                )}
                <span className="text-sm font-semibold">Sound effects</span>
              </div>
              <button
                type="button"
                onClick={handleToggleSound}
                className={`text-xs font-semibold px-3 py-1 rounded-full border transition ${
                  soundMuted
                    ? "bg-surface-muted border-transparent text-muted"
                    : "bg-grid-blue-soft border-grid-blue/35 text-grid-blue"
                }`}
              >
                {soundMuted ? "Muted" : "On"}
              </button>
            </div>

            {/* Web Push Alerts */}
            <div className="p-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <Bell className="w-4 h-4 text-grid-blue shrink-0" />
                <div className="min-w-0">
                  <span className="text-sm font-semibold block">
                    Push notifications
                  </span>
                  {pushStatus === "needs_vapid" && (
                    <span className="text-[11px] text-muted block">
                      Add VAPID keys in Vercel env to activate
                    </span>
                  )}
                  {pushStatus === "unsupported" && (
                    <span className="text-[11px] text-muted block">
                      Install to Home Screen to enable push
                    </span>
                  )}
                  {pushStatus === "denied" && (
                    <span className="text-[11px] text-muted block">
                      Permission blocked in browser settings
                    </span>
                  )}
                </div>
              </div>
              <button
                type="button"
                disabled={pushBusy || pushStatus === "enabled"}
                onClick={() => void handleEnablePush()}
                className={`text-xs font-semibold px-3 py-1 rounded-full border shrink-0 transition ${
                  pushStatus === "enabled"
                    ? "bg-grid-blue-soft border-grid-blue/35 text-grid-blue"
                    : "bg-surface-muted border-border text-foreground hover:border-grid-blue/40"
                }`}
              >
                {pushBusy
                  ? "..."
                  : pushStatus === "enabled"
                    ? "Active"
                    : "Enable"}
              </button>
            </div>

            {/* Reminders & Quiet Hours */}
            <div className="p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold">Quiet hours</span>
                  {savedNotice && (
                    <span className="text-[11px] font-mono text-grid-blue">
                      {savedNotice}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const next = !notificationsOn;
                    setNotificationsOn(next);
                    void savePreferences({ notificationsEnabled: next });
                  }}
                  className={`text-xs font-semibold px-3 py-1 rounded-full border transition ${
                    notificationsOn
                      ? "bg-grid-blue-soft border-grid-blue/35 text-grid-blue"
                      : "bg-surface-muted border-transparent text-muted"
                  }`}
                >
                  {notificationsOn ? "On" : "Paused"}
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="bg-surface-muted rounded-xl px-3 py-2 text-xs flex items-center justify-between">
                  <span className="text-muted">From</span>
                  <input
                    type="time"
                    value={quietStart}
                    onChange={(e) => {
                      setQuietStart(e.target.value);
                      void savePreferences({ quietHoursStart: e.target.value });
                    }}
                    className="bg-transparent font-mono text-xs text-foreground focus:outline-none"
                  />
                </label>
                <label className="bg-surface-muted rounded-xl px-3 py-2 text-xs flex items-center justify-between">
                  <span className="text-muted">Until</span>
                  <input
                    type="time"
                    value={quietEnd}
                    onChange={(e) => {
                      setQuietEnd(e.target.value);
                      void savePreferences({ quietHoursEnd: e.target.value });
                    }}
                    className="bg-transparent font-mono text-xs text-foreground focus:outline-none"
                  />
                </label>
              </div>
            </div>
          </div>
        </section>

        {/* Guide & Interactive Walkthrough */}
        <section className="space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted px-1">
            Guide
          </p>

          <div className="club-panel divide-y divide-border overflow-hidden">
            <div className="p-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <Compass className="w-4 h-4 text-grid-blue shrink-0" />
                <div className="min-w-0">
                  <span className="text-sm font-semibold block">
                    Guided tour
                  </span>
                  <span className="text-[11px] text-muted block">
                    Interactive walkthrough of all 5 tabs
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  playHabitPop();
                  startGuidedTour();
                }}
                className="duo-btn-blue px-3 py-1.5 text-xs inline-flex items-center gap-1.5 shrink-0"
              >
                <Play className="w-3 h-3 fill-current" />
                Play tour
              </button>
            </div>

            <div>
              <button
                type="button"
                onClick={() => setGuidelinesOpen((v) => !v)}
                aria-expanded={guidelinesOpen}
                className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-surface-muted/50 transition"
              >
                <div className="flex items-center gap-2.5">
                  <BookOpen className="w-4 h-4 text-grid-blue shrink-0" />
                  <span className="text-sm font-semibold">App guidelines</span>
                </div>
                <ChevronDown
                  className={`w-4 h-4 text-muted transition-transform ${
                    guidelinesOpen ? "rotate-180" : ""
                  }`}
                />
              </button>

              <AnimatePresence initial={false}>
                {guidelinesOpen && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: "auto", opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.22, ease: "easeInOut" }}
                    className="overflow-hidden border-t border-border/70 bg-surface-muted/35"
                  >
                    <ul className="divide-y divide-border/70 px-4">
                      {APP_GUIDELINES.map((item) => (
                        <li key={item.title} className="py-3 space-y-0.5">
                          <p className="text-xs font-semibold text-foreground">
                            {item.title}
                          </p>
                          <p className="text-[11px] text-muted leading-relaxed">
                            {item.detail}
                          </p>
                        </li>
                      ))}
                    </ul>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </section>

        {/* Data & Account Controls */}
        <section className="space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted px-1">
            Data
          </p>

          <div className="club-panel divide-y divide-border overflow-hidden">
            <a
              href="/api/account/export"
              download="grid-account-export.json"
              className="px-4 py-3.5 text-sm font-medium flex items-center justify-between hover:bg-surface-muted/50 transition"
            >
              <span>Export data (JSON)</span>
              <Download className="w-4 h-4 text-muted" />
            </a>

            <button
              type="button"
              disabled={deleting}
              onClick={() => void handleDeleteAccount()}
              className="w-full px-4 py-3.5 text-sm font-medium text-red-600 dark:text-red-400 flex items-center justify-between hover:bg-red-50/50 dark:hover:bg-red-950/30 disabled:opacity-50 transition"
            >
              <span>Delete account</span>
              {deleting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Trash2 className="w-4 h-4" />
              )}
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}

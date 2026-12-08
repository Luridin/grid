"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import {
  CreditCard,
  Download,
  Loader2,
  LogOut,
  Monitor,
  Moon,
  Sun,
  Trash2,
  Volume2,
  VolumeX,
} from "lucide-react";
import { AuthGate } from "@/components/AuthGate";
import { useLiveStreaks } from "@/components/LiveStreakProvider";
import { UserIdentity } from "@/components/UserIdentity";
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
  liveStreak?: LiveStreakBadgeData;
  profile?: {
    display_name: string;
    handle: string;
    circle_id: string;
    trial_ends_at: string;
    subscription_status: string;
    notifications_enabled: boolean;
    quiet_hours_start: string;
    quiet_hours_end: string;
  } | null;
};

const emptySubscribe = () => () => {};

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

  const [loading, setLoading] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [initialStreak, setInitialStreak] = useState<
    LiveStreakBadgeData | undefined
  >(undefined);
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [handle, setHandle] = useState("");
  const [trialEndsAt, setTrialEndsAt] = useState<string | null>(null);
  const [subscriptionStatus, setSubscriptionStatus] = useState("trial");
  const [quietStart, setQuietStart] = useState("22:00");
  const [quietEnd, setQuietEnd] = useState("07:00");
  const [notificationsOn, setNotificationsOn] = useState(true);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadAccount = useCallback(async () => {
    try {
      const res = await fetch("/api/account", { cache: "no-store" });
      const data = (await res.json()) as AccountPayload;
      if (!data.authenticated) {
        setAuthenticated(false);
        setLoading(false);
        return;
      }
      setAuthenticated(true);
      setUserId(data.userId ?? null);
      setEmail(data.email ?? "");
      if (data.userId && data.liveStreak) {
        setInitialStreak(data.liveStreak);
        setLiveStreak(data.userId, data.liveStreak);
      }
      if (data.profile) {
        setDisplayName(data.profile.display_name);
        setHandle(data.profile.handle);
        setTrialEndsAt(data.profile.trial_ends_at);
        setSubscriptionStatus(data.profile.subscription_status);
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

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    setAuthenticated(false);
    router.refresh();
  }

  async function handleDeleteAccount() {
    const confirmed = window.confirm(
      "Permanently delete your Grid account, posts, habit logs, and all private media? This cannot be undone."
    );
    if (!confirmed) return;

    setDeleting(true);
    const res = await fetch("/api/account", { method: "DELETE" });
    if (res.ok) {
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
        <Loader2 className="w-4 h-4 animate-spin text-accent" />
        Loading account...
      </div>
    );
  }

  if (!authenticated) {
    return <AuthGate />;
  }

  const formattedTrialEnd = trialEndsAt
    ? new Intl.DateTimeFormat("en-IN", {
        day: "numeric",
        month: "long",
        year: "numeric",
      }).format(new Date(trialEndsAt))
    : "—";

  return (
    <div className="flex flex-col">
      <header className="sticky top-0 z-30 bg-background/90 backdrop-blur-md border-b border-border px-5 pt-safe pb-3 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <UserIdentity
            userId={userId}
            name={displayName || "Account"}
            initialStreak={initialStreak}
            size="md"
          />
          <p className="text-xs text-muted truncate">
            @{handle} · {email}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void handleLogout()}
          className="inline-flex items-center gap-1 text-xs text-muted hover:text-foreground px-2.5 py-1.5 rounded-lg border border-border bg-surface"
        >
          <LogOut className="w-3.5 h-3.5" />
          Sign out
        </button>
      </header>

      <div className="px-4 py-4 space-y-4">
        {/* Appearance / Dark Mode */}
        <section className="bg-surface border border-border rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              {theme === "dark" ? (
                <Moon className="w-4 h-4 text-accent" />
              ) : (
                <Sun className="w-4 h-4 text-accent" />
              )}
              <h2 className="text-sm font-semibold">Appearance</h2>
            </div>
            <span className="text-[11px] text-muted capitalize">{theme}</span>
          </div>

          <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-surface-muted border border-border">
            {(
              [
                { id: "light", label: "Light", icon: Sun },
                { id: "dark", label: "Dark", icon: Moon },
                { id: "system", label: "System", icon: Monitor },
              ] as const
            ).map(({ id, label, icon: Icon }) => {
              const active = theme === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => handleThemeSelect(id)}
                  className={`py-2 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1.5 transition ${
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

          <div className="pt-2 border-t border-border flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              {soundMuted ? (
                <VolumeX className="w-4 h-4 text-muted" />
              ) : (
                <Volume2 className="w-4 h-4 text-grid-blue" />
              )}
              <div>
                <p className="text-xs font-semibold text-foreground">
                  UI sound effects
                </p>
                <p className="text-[11px] text-muted">
                  Soft pop on habit check-off &amp; completion chime
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleToggleSound}
              className={`text-[11px] font-semibold px-3 py-1.5 rounded-full border-2 transition ${
                soundMuted
                  ? "bg-surface-muted border-border text-muted"
                  : "bg-grid-blue-soft border-grid-blue/40 text-grid-blue"
              }`}
            >
              {soundMuted ? "Muted" : "On"}
            </button>
          </div>
        </section>

        {/* Trial & Subscription State */}
        <section className="bg-surface border border-border rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CreditCard className="w-4 h-4 text-accent" />
              <h2 className="text-sm font-semibold">Membership</h2>
            </div>
            <span className="text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-accent-soft text-accent capitalize">
              {subscriptionStatus === "trial"
                ? "1-Month Trial"
                : subscriptionStatus}
            </span>
          </div>

          <p className="text-xs text-muted leading-relaxed">
            Trial ends on{" "}
            <strong className="text-foreground">{formattedTrialEnd}</strong>.
            Choose your own subscription before expiry—no ads, ever.
          </p>

          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-xl border border-border bg-background p-3">
              <p className="text-[11px] text-muted">Monthly</p>
              <p className="text-base font-semibold font-mono mt-0.5">₹199</p>
              <p className="text-[11px] text-muted">per month</p>
            </div>
            <div className="rounded-xl border border-accent/40 bg-accent-soft/40 p-3">
              <p className="text-[11px] text-accent font-medium">Annual</p>
              <p className="text-base font-semibold font-mono mt-0.5">₹2,199</p>
              <p className="text-[11px] text-muted">per year</p>
            </div>
          </div>
        </section>

        {/* Quiet Hours & Notification Controls */}
        <section className="bg-surface border border-border rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Moon className="w-4 h-4 text-muted" />
              <h2 className="text-sm font-semibold">
                Reminders &amp; quiet hours
              </h2>
              {savedNotice && (
                <span className="text-[11px] text-accent">{savedNotice}</span>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                const next = !notificationsOn;
                setNotificationsOn(next);
                void savePreferences({ notificationsEnabled: next });
              }}
              className={`text-[11px] font-medium px-2.5 py-1 rounded-full border ${
                notificationsOn
                  ? "bg-accent-soft border-accent text-accent"
                  : "bg-surface-muted border-border text-muted"
              }`}
            >
              {notificationsOn ? "Enabled" : "Paused"}
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label className="bg-surface-muted rounded-xl p-2.5 text-xs space-y-1">
              <span className="text-muted block">Quiet from</span>
              <input
                type="time"
                value={quietStart}
                onChange={(e) => {
                  setQuietStart(e.target.value);
                  void savePreferences({ quietHoursStart: e.target.value });
                }}
                className="bg-transparent font-mono text-sm text-foreground w-full focus:outline-none"
              />
            </label>
            <label className="bg-surface-muted rounded-xl p-2.5 text-xs space-y-1">
              <span className="text-muted block">Until</span>
              <input
                type="time"
                value={quietEnd}
                onChange={(e) => {
                  setQuietEnd(e.target.value);
                  void savePreferences({ quietHoursEnd: e.target.value });
                }}
                className="bg-transparent font-mono text-sm text-foreground w-full focus:outline-none"
              />
            </label>
          </div>
        </section>

        {/* Always-accessible Account Data Controls */}
        <section className="bg-surface border border-border rounded-2xl p-4 space-y-3">
          <div>
            <h2 className="text-sm font-semibold">Your data</h2>
            <p className="text-xs text-muted mt-0.5">
              Export and deletion controls remain accessible even if a trial or
              subscription expires.
            </p>
          </div>

          <div className="space-y-2">
            <a
              href="/api/account/export"
              download="grid-account-export.json"
              className="w-full py-2.5 px-3 rounded-xl border border-border bg-background text-xs font-medium inline-flex items-center justify-center gap-2 hover:bg-surface-muted transition"
            >
              <Download className="w-3.5 h-3.5" />
              Export my data (JSON)
            </a>

            <button
              type="button"
              disabled={deleting}
              onClick={() => void handleDeleteAccount()}
              className="w-full py-2.5 px-3 rounded-xl border border-red-200 bg-red-50/60 text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300 dark:hover:bg-red-950/70 text-xs font-medium inline-flex items-center justify-center gap-2 hover:bg-red-50 disabled:opacity-50 transition"
            >
              {deleting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Trash2 className="w-3.5 h-3.5" />
              )}
              Delete account &amp; all private media
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}

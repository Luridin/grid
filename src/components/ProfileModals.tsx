"use client";

import { useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Bell,
  BookOpen,
  Camera,
  ChevronDown,
  ChevronRight,
  Compass,
  Download,
  Loader2,
  Lock,
  LogOut,
  Monitor,
  Moon,
  Play,
  Sun,
  Trash2,
  UserPen,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { MemberAvatar } from "@/components/MemberAvatar";
import { GRID_SPRING } from "@/components/UserIdentity";
import { APP_GUIDELINES, startGuidedTour } from "@/lib/guided-tour";
import { playHabitPop } from "@/lib/sound";
import type { ThemePreference } from "@/lib/theme";

export type CircleFriendOption = {
  id: string;
  displayName: string;
  handle: string;
};

export function splitDisplayName(displayName: string): {
  firstName: string;
  lastName: string;
} {
  const parts = displayName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { firstName: "", lastName: "" };
  if (parts.length === 1) return { firstName: parts[0], lastName: "" };
  return {
    firstName: parts[0],
    lastName: parts.slice(1).join(" "),
  };
}

export function SettingsSheet({
  open,
  onClose,
  onOpenEditProfile,
  theme,
  onThemeSelect,
  soundMuted,
  onToggleSound,
  pushStatus,
  pushBusy,
  onEnablePush,
  notificationsOn,
  quietStart,
  quietEnd,
  savedNotice,
  onToggleNotifications,
  onQuietStartChange,
  onQuietEndChange,
  onLogout,
  deleting,
  onDeleteAccount,
}: {
  open: boolean;
  onClose: () => void;
  onOpenEditProfile: () => void;
  theme: ThemePreference;
  onThemeSelect: (next: ThemePreference) => void;
  soundMuted: boolean;
  onToggleSound: () => void;
  pushStatus: "idle" | "enabled" | "unsupported" | "needs_vapid" | "denied";
  pushBusy: boolean;
  onEnablePush: () => void;
  notificationsOn: boolean;
  quietStart: string;
  quietEnd: string;
  savedNotice: string | null;
  onToggleNotifications: () => void;
  onQuietStartChange: (val: string) => void;
  onQuietEndChange: (val: string) => void;
  onLogout: () => void;
  deleting: boolean;
  onDeleteAccount: () => void;
}) {
  const [guidelinesOpen, setGuidelinesOpen] = useState(false);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex items-end justify-center"
        >
          <motion.div
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={GRID_SPRING}
            className="w-full max-w-[430px] max-h-[88dvh] flex flex-col bg-background rounded-t-3xl border-t border-border pb-safe overflow-hidden"
          >
            <div className="px-5 pt-5 pb-3.5 border-b border-border bg-surface flex items-center justify-between shrink-0">
              <h2 className="text-base font-bold tracking-tight">Settings</h2>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close settings"
                className="p-1.5 rounded-full hover:bg-surface-muted transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-4 py-4 space-y-5">
              {/* Profile */}
              <section className="space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted px-1">
                  Profile
                </p>

                <div className="club-panel overflow-hidden">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenEditProfile();
                    }}
                    className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-surface-muted/50 transition"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <UserPen className="w-4 h-4 text-grid-blue shrink-0" />
                      <div className="min-w-0 text-left">
                        <span className="text-sm font-semibold block">
                          Edit profile
                        </span>
                        <span className="text-[11px] text-muted block">
                          Photo, name, username, status &amp; email
                        </span>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-muted shrink-0" />
                  </button>
                </div>
              </section>

              {/* Preferences */}
              <section className="space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted px-1">
                  Preferences
                </p>

                <div className="club-panel divide-y divide-border overflow-hidden">
                  {/* Theme */}
                  <div className="p-4 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold">Theme</span>
                      <span className="text-xs text-muted capitalize">
                        {theme}
                      </span>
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
                            onClick={() => onThemeSelect(id)}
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
                      <span className="text-sm font-semibold">
                        Sound effects
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={onToggleSound}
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
                      onClick={onEnablePush}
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

                  {/* Quiet Hours */}
                  <div className="p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold">
                          Quiet hours
                        </span>
                        {savedNotice && (
                          <span className="text-[11px] font-mono text-grid-blue">
                            {savedNotice}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={onToggleNotifications}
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
                          onChange={(e) => onQuietStartChange(e.target.value)}
                          className="bg-transparent font-mono text-base text-foreground focus:outline-none"
                        />
                      </label>
                      <label className="bg-surface-muted rounded-xl px-3 py-2 text-xs flex items-center justify-between">
                        <span className="text-muted">Until</span>
                        <input
                          type="time"
                          value={quietEnd}
                          onChange={(e) => onQuietEndChange(e.target.value)}
                          className="bg-transparent font-mono text-base text-foreground focus:outline-none"
                        />
                      </label>
                    </div>
                  </div>
                </div>
              </section>

              {/* Guide & Guidelines */}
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
                          Interactive walkthrough of Grid
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        playHabitPop();
                        onClose();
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
                        <span className="text-sm font-semibold">
                          App guidelines
                        </span>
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

              {/* Data & Account */}
              <section className="space-y-2 pb-2">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted px-1">
                  Account &amp; Data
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
                    onClick={onLogout}
                    className="w-full px-4 py-3.5 text-sm font-medium flex items-center justify-between hover:bg-surface-muted/50 transition"
                  >
                    <span>Sign out</span>
                    <LogOut className="w-4 h-4 text-muted" />
                  </button>

                  <button
                    type="button"
                    disabled={deleting}
                    onClick={onDeleteAccount}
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
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function EditProfileSheet({
  open,
  onClose,
  userId,
  email,
  avatarUrl,
  avatarBusy,
  avatarError,
  onAvatarFileChange,
  onRemoveAvatar,
  initialDisplayName,
  initialHandle,
  initialStatusText,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  userId: string | null;
  email: string;
  avatarUrl: string | null;
  avatarBusy: boolean;
  avatarError: string | null;
  onAvatarFileChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onRemoveAvatar: () => void;
  initialDisplayName: string;
  initialHandle: string;
  initialStatusText: string;
  onSaved: (next: {
    displayName: string;
    handle: string;
    statusText: string;
  }) => void;
}) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const split = splitDisplayName(initialDisplayName);
  const [firstName, setFirstName] = useState(split.firstName);
  const [lastName, setLastName] = useState(split.lastName);
  const [username, setUsername] = useState(initialHandle);
  const [statusText, setStatusText] = useState(initialStatusText);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaveError(null);
    setSaving(true);

    try {
      const res = await fetch("/api/account", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          firstName,
          lastName,
          handle: username,
          statusText,
        }),
      });

      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        statusText?: string;
        profile?: { display_name: string; handle: string };
      };

      if (!res.ok) {
        setSaveError(data.error || "Could not save profile.");
        return;
      }

      onSaved({
        displayName:
          data.profile?.display_name ??
          [firstName.trim(), lastName.trim()].filter(Boolean).join(" "),
        handle: data.profile?.handle ?? username.trim().toLowerCase(),
        statusText: data.statusText ?? statusText.trim(),
      });
      onClose();
    } catch {
      setSaveError("Network error while saving profile.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex items-end justify-center"
        >
          <motion.form
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={GRID_SPRING}
            onSubmit={handleSave}
            className="w-full max-w-[430px] max-h-[88dvh] overflow-y-auto bg-surface rounded-t-3xl border-t border-border p-5 pb-safe space-y-5"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold tracking-tight">
                Edit profile
              </h2>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close edit profile"
                className="p-1.5 rounded-full hover:bg-surface-muted transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Profile Picture Picker */}
            <div className="flex flex-col items-center gap-2.5 pt-1">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={onAvatarFileChange}
                className="hidden"
              />
              <button
                type="button"
                disabled={avatarBusy}
                onClick={() => fileInputRef.current?.click()}
                className="relative group rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-grid-blue disabled:opacity-60"
              >
                <MemberAvatar
                  seed={userId}
                  name={
                    [firstName, lastName].filter(Boolean).join(" ") ||
                    initialDisplayName ||
                    "Member"
                  }
                  avatarUrl={avatarUrl}
                  size="lg"
                  expandable={false}
                  className="w-20 h-20 text-xl ring-2 ring-border group-hover:ring-grid-blue transition"
                />
                <span className="absolute -bottom-0.5 -right-0.5 w-7 h-7 rounded-full bg-grid-blue text-white flex items-center justify-center ring-2 ring-surface shadow-xs">
                  {avatarBusy ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Camera className="w-3.5 h-3.5" />
                  )}
                </span>
              </button>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  disabled={avatarBusy}
                  onClick={() => fileInputRef.current?.click()}
                  className="text-xs font-semibold text-grid-blue hover:underline disabled:opacity-50"
                >
                  {avatarBusy
                    ? "Uploading..."
                    : avatarUrl
                      ? "Change profile picture"
                      : "Add profile picture"}
                </button>
                {avatarUrl && !avatarBusy && (
                  <button
                    type="button"
                    onClick={onRemoveAvatar}
                    className="text-xs font-medium text-muted hover:text-red-500 transition"
                  >
                    Remove
                  </button>
                )}
              </div>

              {avatarError && (
                <p className="text-xs text-red-600 dark:text-red-400">
                  {avatarError}
                </p>
              )}
            </div>

            {/* Name & Username Fields */}
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2.5">
                <label className="block space-y-1">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                    First Name
                  </span>
                  <input
                    type="text"
                    required
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    placeholder="First name"
                    className="w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-base focus:outline-none focus:border-grid-blue"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                    Last Name
                  </span>
                  <input
                    type="text"
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    placeholder="Last name"
                    className="w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-base focus:outline-none focus:border-grid-blue"
                  />
                </label>
              </div>

              <label className="block space-y-1">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                  Username
                </span>
                <div className="flex items-center rounded-xl border border-border bg-background px-3.5 py-2.5 focus-within:border-grid-blue">
                  <span className="font-mono text-base text-muted mr-1">@</span>
                  <input
                    type="text"
                    required
                    value={username}
                    onChange={(e) =>
                      setUsername(
                        e.target.value
                          .toLowerCase()
                          .replace(/[^a-z0-9_]/g, "")
                      )
                    }
                    placeholder="username"
                    className="flex-1 bg-transparent font-mono text-base focus:outline-none"
                  />
                </div>
              </label>

              <label className="block space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                    Status
                  </span>
                  <span className="font-mono text-[10px] text-muted tabular-nums">
                    {statusText.length}/200
                  </span>
                </div>
                <textarea
                  rows={3}
                  maxLength={200}
                  value={statusText}
                  onChange={(e) => setStatusText(e.target.value.slice(0, 200))}
                  placeholder="Add a short status or current focus..."
                  className="w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-base resize-none focus:outline-none focus:border-grid-blue"
                />
              </label>

              <label className="block space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                    Email
                  </span>
                  <span className="inline-flex items-center gap-1 text-[10px] text-muted">
                    <Lock className="w-2.5 h-2.5" />
                    Read-only
                  </span>
                </div>
                <input
                  type="email"
                  value={email}
                  readOnly
                  disabled
                  className="w-full rounded-xl border border-border/70 bg-surface-muted/70 px-3.5 py-2.5 text-sm font-mono text-muted cursor-not-allowed"
                />
              </label>
            </div>

            {saveError && (
              <p className="text-xs text-red-700 bg-red-50 border border-red-200 dark:bg-red-950/40 dark:border-red-900/60 dark:text-red-300 rounded-xl p-3">
                {saveError}
              </p>
            )}

            <button
              type="submit"
              disabled={saving || avatarBusy}
              className="duo-btn-blue w-full py-3 text-sm inline-flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              Save changes
            </button>
          </motion.form>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function IntroduceFriendsModal({
  open,
  onClose,
  friends,
  onSuccess,
}: {
  open: boolean;
  onClose: () => void;
  friends: CircleFriendOption[];
  onSuccess: (message: string) => void;
}) {
  const [friendAId, setFriendAId] = useState(friends[0]?.id ?? "");
  const [friendBId, setFriendBId] = useState(friends[1]?.id ?? "");
  const [introducing, setIntroducing] = useState(false);
  const [introError, setIntroError] = useState<string | null>(null);

  const effectiveA = friendAId || friends[0]?.id || "";
  const effectiveB = friendBId || friends[1]?.id || "";

  async function handleIntroduce(e: React.FormEvent) {
    e.preventDefault();
    setIntroError(null);
    if (!effectiveA || !effectiveB || effectiveA === effectiveB) {
      setIntroError("Select two different friends.");
      return;
    }

    setIntroducing(true);
    try {
      const res = await fetch("/api/connections/introduce", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ friendAId: effectiveA, friendBId: effectiveB }),
      });
      const data = (await res.json()) as { error?: string; message?: string };
      if (!res.ok) {
        setIntroError(data.error || "Could not send introduction.");
      } else {
        onClose();
        onSuccess(data.message || "Introduction sent.");
      }
    } finally {
      setIntroducing(false);
    }
  }

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-end justify-center"
        >
          <motion.form
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={GRID_SPRING}
            onSubmit={handleIntroduce}
            className="w-full max-w-[430px] bg-surface rounded-t-3xl border-t border-border p-5 pb-safe space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold tracking-tight">
                Introduce two friends
              </h2>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="p-1.5 rounded-full hover:bg-surface-muted"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <label className="block space-y-1">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                  First friend
                </span>
                <select
                  value={effectiveA}
                  onChange={(e) => setFriendAId(e.target.value)}
                  className="w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-base focus:outline-none focus:border-grid-blue"
                >
                  {friends.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.displayName} (@{f.handle})
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                  Second friend
                </span>
                <select
                  value={effectiveB}
                  onChange={(e) => setFriendBId(e.target.value)}
                  className="w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-base focus:outline-none focus:border-grid-blue"
                >
                  {friends.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.displayName} (@{f.handle})
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {introError && (
              <p className="text-xs text-red-700 bg-red-50 border border-red-200 dark:bg-red-950/40 dark:border-red-900/60 dark:text-red-300 rounded-xl p-2.5">
                {introError}
              </p>
            )}

            <button
              type="submit"
              disabled={introducing}
              className="duo-btn-blue w-full py-3 text-sm inline-flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {introducing && <Loader2 className="w-4 h-4 animate-spin" />}
              Send introduction
            </button>
          </motion.form>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

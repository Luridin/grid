"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowUpRight, X } from "lucide-react";
import { playHabitPop } from "@/lib/sound";

const AVATAR_STYLES = [
  "from-[#11151f] to-[#2563eb] text-white",
  "from-[#1e293b] to-[#475569] text-white",
  "from-[#1d4ed8] to-[#3b82f6] text-white",
  "from-[#0f172a] to-[#334155] text-white",
  "from-[#1e3a8a] to-[#2563eb] text-white",
  "from-[#27272a] to-[#52525b] text-white",
];

const LIGHTBOX_SPRING = {
  type: "spring" as const,
  stiffness: 380,
  damping: 28,
};

// Lightweight client-side override store so uploading/removing a photo on Account
// immediately updates every avatar across Feed, Circle, Timeline, Today, and Activity.
const avatarOverrides = new Map<string, string | null>();
const listeners = new Set<() => void>();

function subscribeOverrides(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function setLocalAvatarOverride(
  userId: string,
  avatarUrl: string | null
) {
  avatarOverrides.set(userId, avatarUrl);
  for (const listener of listeners) {
    listener();
  }
}

export function clearLocalAvatarOverrides() {
  avatarOverrides.clear();
  for (const listener of listeners) {
    listener();
  }
}

// Global singleton lightbox store so clicking any MemberAvatar opens an enlarged view
// with zero per-row modal overhead.
type AvatarLightboxPayload = {
  seed?: string | null;
  name: string;
  handle?: string | null;
  avatarUrl?: string | null;
  isOwnAccountHero?: boolean;
};

let activeLightbox: AvatarLightboxPayload | null = null;
const lightboxListeners = new Set<() => void>();

function subscribeLightbox(listener: () => void) {
  lightboxListeners.add(listener);
  return () => {
    lightboxListeners.delete(listener);
  };
}

function getLightboxSnapshot(): AvatarLightboxPayload | null {
  return activeLightbox;
}

function getServerLightboxSnapshot(): AvatarLightboxPayload | null {
  return null;
}

export function openAvatarLightbox(payload: AvatarLightboxPayload) {
  activeLightbox = payload;
  for (const listener of lightboxListeners) {
    listener();
  }
}

export function closeAvatarLightbox() {
  if (!activeLightbox) return;
  activeLightbox = null;
  for (const listener of lightboxListeners) {
    listener();
  }
}

function hashSeed(input: string): number {
  let h = 0;
  for (let i = 0; i < input.length; i += 1) {
    h = (h * 31 + input.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

function getInitials(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? "")
      .join("") || "G"
  );
}

export function MemberAvatar({
  seed,
  name,
  handle,
  avatarUrl,
  size = "md",
  expandable = true,
  isOwnAccountHero = false,
  className = "",
}: {
  seed?: string | null;
  name: string;
  handle?: string | null;
  avatarUrl?: string | null;
  size?: "xs" | "sm" | "md" | "lg";
  expandable?: boolean;
  isOwnAccountHero?: boolean;
  className?: string;
}) {
  const override = useSyncExternalStore(
    subscribeOverrides,
    () =>
      seed && avatarOverrides.has(seed) ? avatarOverrides.get(seed) : undefined,
    () => undefined
  );

  const effectiveUrl = override !== undefined ? override : (avatarUrl ?? null);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const showImage = Boolean(effectiveUrl && failedUrl !== effectiveUrl);

  const palette =
    AVATAR_STYLES[hashSeed(seed || name || "G") % AVATAR_STYLES.length];
  const initials = getInitials(name);

  const sizeClass =
    size === "xs"
      ? "w-5 h-5 text-[9px]"
      : size === "sm"
        ? "w-8 h-8 text-[11px]"
        : size === "lg"
          ? "w-14 h-14 text-base"
          : "w-10 h-10 text-xs";

  function handleExpand(e: React.MouseEvent | React.KeyboardEvent) {
    if (!expandable) return;
    e.preventDefault();
    e.stopPropagation();
    playHabitPop();
    openAvatarLightbox({
      seed,
      name,
      handle,
      avatarUrl: showImage ? effectiveUrl : null,
      isOwnAccountHero,
    });
  }

  return (
    <div
      role={expandable ? "button" : undefined}
      tabIndex={expandable ? 0 : undefined}
      aria-hidden={expandable ? undefined : "true"}
      aria-label={expandable ? `View ${name}'s profile picture` : undefined}
      onClick={expandable ? handleExpand : undefined}
      onKeyDown={
        expandable
          ? (e) => {
              if (e.key === "Enter" || e.key === " ") {
                handleExpand(e);
              }
            }
          : undefined
      }
      className={`rounded-full overflow-hidden bg-gradient-to-br ${palette} ${sizeClass} font-bold tracking-tight flex items-center justify-center shrink-0 ring-1 ring-white/15 shadow-xs ${
        expandable
          ? "cursor-pointer active:scale-95 transition-transform focus:outline-none focus-visible:ring-2 focus-visible:ring-grid-blue"
          : ""
      } ${className}`}
    >
      {showImage ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={effectiveUrl!}
          alt={name}
          loading="lazy"
          decoding="async"
          onError={() => setFailedUrl(effectiveUrl)}
          className="w-full h-full object-cover"
        />
      ) : (
        initials
      )}
    </div>
  );
}

export function AvatarLightbox() {
  const pathname = usePathname();
  const target = useSyncExternalStore(
    subscribeLightbox,
    getLightboxSnapshot,
    getServerLightboxSnapshot
  );
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  useEffect(() => {
    closeAvatarLightbox();
  }, [pathname]);

  useEffect(() => {
    if (!target) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        closeAvatarLightbox();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [target]);

  const cleanHandle = target?.handle?.trim().replace(/^@+/, "") || null;
  const identifier = cleanHandle || target?.seed?.trim() || null;
  const profileHref = identifier
    ? `/u/${encodeURIComponent(identifier)}`
    : null;
  const isAlreadyOnTargetProfile = Boolean(
    target?.isOwnAccountHero ||
      (identifier &&
        pathname.toLowerCase() ===
          `/u/${encodeURIComponent(identifier)}`.toLowerCase()) ||
      (target?.seed &&
        pathname.toLowerCase() ===
          `/u/${encodeURIComponent(target.seed)}`.toLowerCase())
  );

  const palette = target
    ? AVATAR_STYLES[
        hashSeed(target.seed || target.name || "G") % AVATAR_STYLES.length
      ]
    : AVATAR_STYLES[0];
  const showImage = Boolean(
    target?.avatarUrl && failedUrl !== target.avatarUrl
  );

  return (
    <AnimatePresence>
      {target && (
        <motion.div
          key="avatar-lightbox"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          role="dialog"
          aria-modal="true"
          aria-label={`${target.name}'s profile picture`}
          onClick={closeAvatarLightbox}
          className="fixed inset-0 z-[70] bg-black/82 backdrop-blur-md flex items-center justify-center p-6"
        >
          <motion.div
            initial={{ scale: 0.88, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.92, opacity: 0 }}
            transition={LIGHTBOX_SPRING}
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-[310px] flex flex-col items-center gap-4"
          >
            <button
              type="button"
              onClick={closeAvatarLightbox}
              aria-label="Close enlarged profile picture"
              className="self-end w-9 h-9 rounded-full bg-white/12 border border-white/15 text-white hover:bg-white/20 active:scale-95 flex items-center justify-center transition"
            >
              <X className="w-4 h-4" />
            </button>

            <div
              className={`w-64 h-64 sm:w-72 sm:h-72 rounded-full overflow-hidden bg-gradient-to-br ${palette} ring-4 ring-white/15 shadow-[0_24px_64px_rgba(0,0,0,0.65)] flex items-center justify-center`}
            >
              {showImage ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={target.avatarUrl!}
                  alt={target.name}
                  onError={() => setFailedUrl(target.avatarUrl ?? null)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <span className="text-6xl font-bold tracking-tight text-white select-none">
                  {getInitials(target.name)}
                </span>
              )}
            </div>

            <div className="text-center space-y-2">
              <div>
                <p className="text-base font-bold text-white tracking-tight">
                  {target.name}
                </p>
                {cleanHandle && (
                  <p className="font-mono text-xs text-white/60">
                    @{cleanHandle}
                  </p>
                )}
              </div>

              {profileHref && !isAlreadyOnTargetProfile && (
                <Link
                  href={profileHref}
                  onClick={closeAvatarLightbox}
                  className="inline-flex items-center gap-1 rounded-full bg-white/12 hover:bg-white/20 border border-white/15 px-3.5 py-1.5 text-xs font-semibold text-white transition"
                >
                  View profile
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </Link>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

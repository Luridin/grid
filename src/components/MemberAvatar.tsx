"use client";

import { useState, useSyncExternalStore } from "react";

const AVATAR_STYLES = [
  "from-[#11151f] to-[#2563eb] text-white",
  "from-[#1e293b] to-[#475569] text-white",
  "from-[#1d4ed8] to-[#3b82f6] text-white",
  "from-[#0f172a] to-[#334155] text-white",
  "from-[#1e3a8a] to-[#2563eb] text-white",
  "from-[#27272a] to-[#52525b] text-white",
];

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

function hashSeed(input: string): number {
  let h = 0;
  for (let i = 0; i < input.length; i += 1) {
    h = (h * 31 + input.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

export function MemberAvatar({
  seed,
  name,
  avatarUrl,
  size = "md",
  className = "",
}: {
  seed?: string | null;
  name: string;
  avatarUrl?: string | null;
  size?: "xs" | "sm" | "md" | "lg";
  className?: string;
}) {
  const override = useSyncExternalStore(
    subscribeOverrides,
    () => (seed && avatarOverrides.has(seed) ? avatarOverrides.get(seed) : undefined),
    () => undefined
  );

  const effectiveUrl = override !== undefined ? override : avatarUrl ?? null;
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const showImage = Boolean(effectiveUrl && failedUrl !== effectiveUrl);

  const palette =
    AVATAR_STYLES[hashSeed(seed || name || "G") % AVATAR_STYLES.length];
  const initials =
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? "")
      .join("") || "G";

  const sizeClass =
    size === "xs"
      ? "w-5 h-5 text-[9px]"
      : size === "sm"
        ? "w-8 h-8 text-[11px]"
        : size === "lg"
          ? "w-14 h-14 text-base"
          : "w-10 h-10 text-xs";

  return (
    <div
      aria-hidden="true"
      className={`rounded-full overflow-hidden bg-gradient-to-br ${palette} ${sizeClass} font-bold tracking-tight flex items-center justify-center shrink-0 ring-1 ring-white/15 shadow-xs ${className}`}
    >
      {showImage ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={effectiveUrl!}
          alt=""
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

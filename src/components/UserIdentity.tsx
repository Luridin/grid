"use client";

import { useLiveStreak } from "@/components/LiveStreakProvider";
import type {
  LiveStreakBadgeData,
  StreakTodayStatus,
} from "@/lib/live-streaks";

export function StreakPill({
  streak,
  todayStatus,
  size = "sm",
}: {
  streak: number;
  todayStatus: StreakTodayStatus;
  size?: "xs" | "sm" | "md";
}) {
  const isCompleted = todayStatus === "COMPLETED";
  const isRecovery = todayStatus === "RECOVERY_WINDOW";
  const isZero = streak <= 0 && !isCompleted && !isRecovery;

  // Spec §5.2: Blue, Black, White & Grey Palette
  const paletteClass = isCompleted
    ? "bg-grid-blue text-white border-grid-blue"
    : isRecovery
      ? "bg-surface-muted text-foreground border-dashed border-foreground/55"
      : isZero
        ? "bg-surface-muted/80 text-muted border-border/80"
        : "bg-surface text-foreground border-border";

  const sizeClass =
    size === "xs"
      ? "text-[10px] px-1.5 py-0 min-w-[20px] h-[17px]"
      : size === "md"
        ? "text-xs px-2 py-0.5 min-w-[26px] h-[22px]"
        : "text-[11px] px-1.5 py-0.5 min-w-[22px] h-[19px]";

  const title = isCompleted
    ? `${streak}-day streak · Completed today`
    : isRecovery
      ? `${streak}-day streak · In 24h recovery window`
      : todayStatus === "REST_DAY"
        ? `${streak}-day streak · Rest day`
        : streak > 0
          ? `${streak}-day streak · Pending today`
          : "0-day streak";

  return (
    <span
      title={title}
      aria-label={title}
      className={`inline-flex items-center justify-center rounded-md border font-mono font-semibold leading-none tabular-nums align-middle shrink-0 transition-colors ${paletteClass} ${sizeClass}`}
    >
      {streak}
    </span>
  );
}

/**
 * Single shared identity component (Spec §5):
 * Renders a member's name/handle alongside their live streak badge across
 * Feed posts, Comments, Circle connections, In-App Nudges, and Profile/Timeline.
 */
export function UserIdentity({
  userId,
  name,
  handle,
  initialStreak,
  size = "sm",
  inline = false,
  className = "",
}: {
  userId?: string | null;
  name: string;
  handle?: string | null;
  initialStreak?: LiveStreakBadgeData;
  size?: "xs" | "sm" | "md";
  inline?: boolean;
  className?: string;
}) {
  const live = useLiveStreak(userId, initialStreak);

  if (inline) {
    return (
      <span
        className={`inline-flex items-center gap-1.5 align-baseline ${className}`}
      >
        <span className="font-semibold text-foreground">{name}</span>
        <StreakPill
          streak={live.currentStreak}
          todayStatus={live.todayStatus}
          size={size}
        />
      </span>
    );
  }

  return (
    <div className={`min-w-0 ${className}`}>
      <div className="flex items-center gap-1.5">
        <span
          className={`font-semibold text-foreground truncate ${
            size === "md" ? "text-lg tracking-tight" : "text-sm leading-tight"
          }`}
        >
          {name}
        </span>
        <StreakPill
          streak={live.currentStreak}
          todayStatus={live.todayStatus}
          size={size}
        />
      </div>
      {handle && (
        <p className="text-[11px] text-muted truncate">
          @{handle.replace(/^@/, "")}
        </p>
      )}
    </div>
  );
}

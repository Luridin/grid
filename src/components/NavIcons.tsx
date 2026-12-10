"use client";

type NavIconProps = {
  active: boolean;
  className?: string;
};

/**
 * Feed — Bespoke 2x2 asymmetric Grid mark (echoes Grid's identity & card deck).
 */
export function FeedNavIcon({ active, className = "w-[22px] h-[22px]" }: NavIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <rect
        x="3"
        y="3"
        width="8"
        height="10"
        rx="2.5"
        fill={active ? "currentColor" : "none"}
        stroke="currentColor"
        strokeWidth={active ? 1.6 : 1.9}
      />
      <rect
        x="13"
        y="3"
        width="8"
        height="6"
        rx="2.5"
        fill={active ? "currentColor" : "none"}
        fillOpacity={active ? 0.35 : 0}
        stroke="currentColor"
        strokeWidth={active ? 1.6 : 1.9}
      />
      <rect
        x="13"
        y="11"
        width="8"
        height="10"
        rx="2.5"
        fill={active ? "currentColor" : "none"}
        stroke="currentColor"
        strokeWidth={active ? 1.6 : 1.9}
      />
      <rect
        x="3"
        y="15"
        width="8"
        height="6"
        rx="2.5"
        fill={active ? "currentColor" : "none"}
        fillOpacity={active ? 0.35 : 0}
        stroke="currentColor"
        strokeWidth={active ? 1.6 : 1.9}
      />
    </svg>
  );
}

/**
 * Circle — Interlocking inner-circle orbit mark (close friends, not generic stick figures).
 */
export function CircleNavIcon({ active, className = "w-[22px] h-[22px]" }: NavIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <circle
        cx="9.5"
        cy="12"
        r="6.25"
        fill={active ? "currentColor" : "none"}
        fillOpacity={active ? 0.25 : 0}
        stroke="currentColor"
        strokeWidth={active ? 2.1 : 1.9}
      />
      <circle
        cx="14.5"
        cy="12"
        r="6.25"
        fill={active ? "currentColor" : "none"}
        fillOpacity={active ? 0.25 : 0}
        stroke="currentColor"
        strokeWidth={active ? 2.1 : 1.9}
      />
      <circle
        cx="12"
        cy="12"
        r={active ? 2.2 : 1.5}
        fill="currentColor"
      />
    </svg>
  );
}

/**
 * Today — Sharp kinetic lightning bolt (center hero action, Whoop/Strava energy).
 */
export function TodayNavIcon({ active, className = "w-[23px] h-[23px]" }: NavIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M13.2 2.75L4.8 13.1c-.4.49-.05 1.22.58 1.22h5.37l-.95 6.93c-.09.68.76 1.07 1.2.54l8.2-10.12c.4-.49.05-1.22-.58-1.22h-5.37l.95-7.16c.09-.68-.76-1.07-1.2-.54z"
        fill={active ? "currentColor" : "none"}
        stroke="currentColor"
        strokeWidth={active ? 1.6 : 1.9}
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * Timeline — Vertical chronological milestone rail with nodes (personal log).
 */
export function TimelineNavIcon({ active, className = "w-[22px] h-[22px]" }: NavIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M6.5 4.5v15"
        stroke="currentColor"
        strokeWidth={active ? 2.2 : 1.9}
        strokeLinecap="round"
        strokeOpacity={active ? 0.45 : 0.6}
      />
      <circle
        cx="6.5"
        cy="6.5"
        r="2.4"
        fill={active ? "currentColor" : "var(--surface)"}
        stroke="currentColor"
        strokeWidth="1.9"
      />
      <circle
        cx="6.5"
        cy="12"
        r="2.4"
        fill={active ? "currentColor" : "var(--surface)"}
        stroke="currentColor"
        strokeWidth="1.9"
      />
      <circle
        cx="6.5"
        cy="17.5"
        r="2.4"
        fill={active ? "currentColor" : "var(--surface)"}
        stroke="currentColor"
        strokeWidth="1.9"
      />
      <path
        d="M12.5 6.5h7.5M12.5 12h5.5M12.5 17.5h7.5"
        stroke="currentColor"
        strokeWidth={active ? 2.3 : 1.9}
        strokeLinecap="round"
      />
    </svg>
  );
}

/**
 * Account — Crisp duotone squircle profile badge.
 */
export function AccountNavIcon({ active, className = "w-[22px] h-[22px]" }: NavIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <rect
        x="3.25"
        y="3.25"
        width="17.5"
        height="17.5"
        rx="5.5"
        fill={active ? "currentColor" : "none"}
        fillOpacity={active ? 0.18 : 0}
        stroke="currentColor"
        strokeWidth={active ? 2.1 : 1.9}
      />
      <circle
        cx="12"
        cy="9.5"
        r="2.8"
        fill={active ? "currentColor" : "none"}
        stroke="currentColor"
        strokeWidth="1.8"
      />
      <path
        d="M7.2 17.6c.85-2.15 2.55-3.3 4.8-3.3s3.95 1.15 4.8 3.3"
        stroke="currentColor"
        strokeWidth={active ? 2.1 : 1.85}
        strokeLinecap="round"
      />
    </svg>
  );
}

"use client";

const AVATAR_STYLES = [
  "from-[#11151f] to-[#2563eb] text-white",
  "from-[#1e293b] to-[#475569] text-white",
  "from-[#1d4ed8] to-[#3b82f6] text-white",
  "from-[#0f172a] to-[#334155] text-white",
  "from-[#1e3a8a] to-[#2563eb] text-white",
  "from-[#27272a] to-[#52525b] text-white",
];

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
  size = "md",
}: {
  seed?: string | null;
  name: string;
  size?: "sm" | "md" | "lg";
}) {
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
    size === "sm"
      ? "w-8 h-8 text-[11px]"
      : size === "lg"
        ? "w-12 h-12 text-base"
        : "w-10 h-10 text-xs";

  return (
    <div
      aria-hidden="true"
      className={`rounded-full bg-gradient-to-br ${palette} ${sizeClass} font-bold tracking-tight flex items-center justify-center shrink-0 ring-1 ring-white/15 shadow-xs`}
    >
      {initials}
    </div>
  );
}

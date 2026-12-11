"use client";

import { useId } from "react";
import { motion } from "framer-motion";

export const GRID_LOGO_OUTER_PATH =
  "M60 8 L105.5 34.27 V48.34 L83.11 61.26 L105.5 74.19 V125.83 L60 152 L14.5 125.83 V34.27 Z";

export const GRID_LOGO_INNER_PATH =
  "M60 34.36 L82.47 47.35 V60.31 L78.98 62.31 L60 51.35 L51.82 56.08 V104.07 L68.18 113.51 V95.34 L60 90.61 V73.74 L82.47 86.76 V138.53 L37.53 112.59 V47.35 Z";

export const GRID_LOGO_COMBINED_PATH = `${GRID_LOGO_OUTER_PATH} ${GRID_LOGO_INNER_PATH}`;

/**
 * Crisp static SVG mark of the hexagonal Grid "G" logo.
 * Uses `currentColor` with evenodd transparency so it adapts to any surface/theme.
 */
export function GridLogo({
  className = "w-6 h-8",
}: {
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 120 160"
      fill="none"
      className={className}
      aria-label="Grid logo"
    >
      <path
        d={GRID_LOGO_COMBINED_PATH}
        fill="currentColor"
        fillRule="evenodd"
        clipRule="evenodd"
      />
    </svg>
  );
}

/**
 * Animated hero version of the Grid hexagonal vector mark for Login, AuthGate & Invite.
 * - Precision cobalt wireframe stroke-draw reveal
 * - Crisp solid fill snap + periodic diagonal light sheen
 * - Subtle ambient cobalt glow & springy tap interaction
 */
export function AnimatedGridLogo({
  size = 76,
  className = "",
}: {
  size?: number;
  className?: string;
}) {
  const uid = useId().replace(/:/g, "");
  const clipId = `grid-logo-clip-${uid}`;
  const sheenId = `grid-logo-sheen-${uid}`;
  const height = Math.round((size * 160) / 120);

  return (
    <motion.div
      initial={{ scale: 0.84, opacity: 0, y: 10 }}
      animate={{ scale: 1, opacity: 1, y: 0 }}
      transition={{ type: "spring", stiffness: 320, damping: 24 }}
      whileHover={{ scale: 1.05 }}
      whileTap={{ scale: 0.93 }}
      className={`relative inline-flex items-center justify-center select-none ${className}`}
    >
      {/* Ambient cobalt pulse behind the hexagon */}
      <motion.div
        aria-hidden="true"
        animate={{
          opacity: [0.35, 0.65, 0.35],
          scale: [0.92, 1.08, 0.92],
        }}
        transition={{
          duration: 3.6,
          repeat: Infinity,
          ease: "easeInOut",
        }}
        style={{ width: size * 1.45, height: size * 1.45 }}
        className="absolute rounded-full bg-grid-blue/30 blur-2xl pointer-events-none"
      />

      {/* Precision orbiting hairline hexagon ring */}
      <motion.svg
        viewBox="0 0 120 160"
        width={size}
        height={height}
        fill="none"
        className="relative z-10 overflow-visible drop-shadow-[0_10px_24px_rgba(37,99,235,0.28)]"
        aria-label="Grid"
      >
        <defs>
          <clipPath id={clipId}>
            <path d={GRID_LOGO_COMBINED_PATH} clipRule="evenodd" />
          </clipPath>
          <linearGradient id={sheenId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#60A5FA" stopOpacity="0" />
            <stop offset="50%" stopColor="#60A5FA" stopOpacity="0.85" />
            <stop offset="100%" stopColor="#60A5FA" stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* Stage 1: Geometric wireframe stroke draw */}
        <motion.path
          d={GRID_LOGO_OUTER_PATH}
          stroke="#3B82F6"
          strokeWidth="2.8"
          strokeLinejoin="miter"
          initial={{ pathLength: 0, opacity: 1 }}
          animate={{ pathLength: 1, opacity: [1, 1, 0.35] }}
          transition={{
            pathLength: { duration: 0.85, ease: [0.22, 1, 0.36, 1] },
            opacity: { duration: 1.25, times: [0, 0.7, 1], ease: "easeOut" },
          }}
        />
        <motion.path
          d={GRID_LOGO_INNER_PATH}
          stroke="#60A5FA"
          strokeWidth="2.2"
          strokeLinejoin="miter"
          initial={{ pathLength: 0, opacity: 1 }}
          animate={{ pathLength: 1, opacity: [1, 1, 0.2] }}
          transition={{
            pathLength: {
              duration: 0.85,
              delay: 0.14,
              ease: [0.22, 1, 0.36, 1],
            },
            opacity: {
              duration: 1.25,
              delay: 0.14,
              times: [0, 0.7, 1],
              ease: "easeOut",
            },
          }}
        />

        {/* Stage 2: Crisp solid monogram reveal */}
        <motion.path
          d={GRID_LOGO_COMBINED_PATH}
          fill="currentColor"
          fillRule="evenodd"
          clipRule="evenodd"
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.45, delay: 0.62, ease: "easeOut" }}
          style={{ transformOrigin: "60px 80px" }}
        />

        {/* Stage 3: Periodic electric cobalt diagonal sheen clipped strictly to the logo */}
        <g clipPath={`url(#${clipId})`}>
          <motion.rect
            x="-90"
            y="-20"
            width="60"
            height="210"
            fill={`url(#${sheenId})`}
            transform="rotate(24 60 80)"
            initial={{ x: -130, opacity: 0 }}
            animate={{ x: [-130, 170], opacity: [0, 0.95, 0] }}
            transition={{
              duration: 1.15,
              delay: 1.05,
              repeat: Infinity,
              repeatDelay: 4.2,
              ease: "easeInOut",
            }}
          />
        </g>
      </motion.svg>
    </motion.div>
  );
}

"use client";

export type TourStepId =
  | "welcome"
  | "feed"
  | "circle"
  | "today"
  | "timeline"
  | "account";

export type TourStep = {
  id: TourStepId;
  route: string | null; // null keeps current route
  dockHref: string | null; // highlights matching bottom-bar tab
  eyebrow: string;
  title: string;
  body: string;
  highlights: string[];
};

export const GUIDED_TOUR_STEPS: TourStep[] = [
  {
    id: "welcome",
    route: null,
    dockHref: null,
    eyebrow: "Welcome to Grid",
    title: "Your private club for daily discipline.",
    body: "No ads, no public feeds, no reels — just your daily habits and the close friends who keep you showing up.",
    highlights: [
      "Private habit logs by default",
      "Live streak badges beside every friend's name",
      "Invite-only close-friend circle",
    ],
  },
  {
    id: "feed",
    route: "/",
    dockHref: "/",
    eyebrow: "1 · Feed",
    title: "Swipe through your circle's updates.",
    body: "Every check-in appears as a focused card with comments right underneath.",
    highlights: [
      "Swipe right for next post, swipe left to go back",
      "Tap 🔥 💪 👏 ⚡ for instant reactions or reply below",
      "Tap Post anytime to share a quick update",
    ],
  },
  {
    id: "circle",
    route: "/circle",
    dockHref: "/circle",
    eyebrow: "2 · Circle",
    title: "Invite close friends & introduce people.",
    body: "Every invite link is single-use and automatically connects you once redeemed.",
    highlights: [
      "Generate invite links from your Club Passes",
      "Toggle check-in nudges per friend anytime",
      "Introduce two friends — both must accept to connect",
    ],
  },
  {
    id: "today",
    route: "/today",
    dockHref: "/today",
    eyebrow: "3 · Today & Analytics",
    title: "Light up your Grid & grow your streak.",
    body: "Pick Core habits (+10 XP, streak-bearing) and optional Bonus habits (+5 XP). Hit 100% of Core habits to light up today's blue tile (+25 XP).",
    highlights: [
      "T+1 Lock: mid-day difficulty edits apply tomorrow",
      "2-hour grace window until 2 AM + 24h recovery",
      "Switch to Analytics at the top for your 30-day grid",
    ],
  },
  {
    id: "timeline",
    route: "/timeline",
    dockHref: "/timeline",
    eyebrow: "4 · Timeline",
    title: "Your personal chronological log.",
    body: "Every post and shared streak milestone you publish is saved here, newest first, along with your friends' replies.",
    highlights: [
      "Revisit past check-ins and notes in order",
      "Delete any post cleanly whenever you want",
    ],
  },
  {
    id: "account",
    route: "/account",
    dockHref: "/account",
    eyebrow: "5 · Account",
    title: "Personalize Grid & replay anytime.",
    body: "Add a profile photo, pick Light or Dark mode, toggle UI sounds & push alerts, or export your data.",
    highlights: [
      "Tap your avatar to upload a photo shown everywhere",
      "Replay this guided tour anytime under Guide",
    ],
  },
];

export const APP_GUIDELINES = [
  {
    title: "Feed gestures",
    detail:
      "Swipe right to move to the next card and swipe left to return to the previous one. Tap an emoji to react or type a note below.",
  },
  {
    title: "Core vs. Bonus habits",
    detail:
      "Core habits (+10 XP) advance your daily streak when all scheduled Core items hit 100% (+25 XP Perfect Day bonus). Bonus habits (+5 XP) never break your streak.",
  },
  {
    title: "T+1 Lock & honest history",
    detail:
      "Lowering targets or disabling an active Core habit mid-day takes effect tomorrow at 00:00. Rest days keep your streak intact without incrementing it; recovered days stay honestly marked.",
  },
  {
    title: "Live streak badge colors",
    detail:
      "Solid Blue = today's Core habits done · Outlined = active streak pending today · Dashed = 24h recovery window · Muted 0 = starting fresh.",
  },
  {
    title: "Privacy & close circle",
    detail:
      "Raw habit logs are strictly private to you. Friends only see posts you explicitly share and your aggregate live streak number. Blocking immediately revokes all access.",
  },
] as const;

const STORAGE_KEY = "grid_guided_tour_v1_done";

type TourState = {
  active: boolean;
  stepIndex: number;
};

let state: TourState = { active: false, stepIndex: 0 };
let autoCheckedThisSession = false;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) {
    listener();
  }
}

export function subscribeTour(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getTourSnapshot(): TourState {
  return state;
}

const SERVER_TOUR_SNAPSHOT: TourState = { active: false, stepIndex: 0 };
export function getServerTourSnapshot(): TourState {
  return SERVER_TOUR_SNAPSHOT;
}

export function hasCompletedGuidedTour(): boolean {
  if (typeof window === "undefined") return true;
  try {
    return window.localStorage.getItem(STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function persistTourCompleted() {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, "1");
  } catch {
    // ignore
  }
}

/**
 * Automatically starts the guided tour once for first-time authenticated users.
 */
export function triggerFirstTimeTourIfNeeded() {
  if (typeof window === "undefined") return;
  if (autoCheckedThisSession || state.active) return;
  autoCheckedThisSession = true;

  if (!hasCompletedGuidedTour()) {
    state = { active: true, stepIndex: 0 };
    emit();
  }
}

/**
 * Manually launches (or replays) the guided tour from Step 0.
 */
export function startGuidedTour() {
  autoCheckedThisSession = true;
  state = { active: true, stepIndex: 0 };
  emit();
}

export function setTourStep(nextIndex: number) {
  const clamped = Math.max(
    0,
    Math.min(GUIDED_TOUR_STEPS.length - 1, nextIndex)
  );
  state = { ...state, stepIndex: clamped };
  emit();
}

export function completeGuidedTour() {
  persistTourCompleted();
  state = { active: false, stepIndex: 0 };
  emit();
}

export function resetTourSessionCheck() {
  autoCheckedThisSession = false;
  state = { active: false, stepIndex: 0 };
  emit();
}

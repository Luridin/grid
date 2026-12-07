export type ActivityType =
  | "resistance_training"
  | "step_counter"
  | "sunlight"
  | "water"
  | "meditation"
  | "custom";

export type TrackingMethod = "checkbox" | "duration" | "quantity" | "counter";
export type ActivityTier = "CORE" | "BONUS";

export const MAX_ACTIVE_CUSTOM_ACTIVITIES = 3;
export const MAX_ACTIVITY_NAME_LENGTH = 40;
export const XP_PER_CORE = 10;
export const XP_PER_BONUS = 5;
export const XP_PERFECT_DAY_BONUS = 25;
export const STREAK_MILESTONES = [7, 14, 30, 60, 100, 365] as const;

export type ActivityPreset = {
  activityType: Exclude<ActivityType, "custom">;
  title: string;
  description: string;
  defaultMethod: TrackingMethod;
  defaultTarget: number;
  defaultUnit: string;
  defaultIncrement: number;
  defaultScheduledDays: number[];
  defaultTier: ActivityTier;
  minTarget?: number;
  maxTarget?: number;
  supportsRestDays: boolean;
};

export const ACTIVITY_PRESETS: ActivityPreset[] = [
  {
    activityType: "resistance_training",
    title: "Strength Training",
    description: "Scheduled workout days with automatic rest days in between.",
    defaultMethod: "checkbox",
    defaultTarget: 1,
    defaultUnit: "session",
    defaultIncrement: 1,
    defaultScheduledDays: [1, 3, 5],
    defaultTier: "CORE",
    supportsRestDays: true,
  },
  {
    activityType: "step_counter",
    title: "Daily Steps",
    description: "10,000 steps default (editable 5,000 – 20,000).",
    defaultMethod: "counter",
    defaultTarget: 10000,
    defaultUnit: "steps",
    defaultIncrement: 1000,
    defaultScheduledDays: [0, 1, 2, 3, 4, 5, 6],
    defaultTier: "CORE",
    minTarget: 5000,
    maxTarget: 20000,
    supportsRestDays: true,
  },
  {
    activityType: "sunlight",
    title: "Sunlight Exposure",
    description: "15 minutes outdoors (editable 5 – 60 min).",
    defaultMethod: "duration",
    defaultTarget: 15,
    defaultUnit: "min",
    defaultIncrement: 5,
    defaultScheduledDays: [0, 1, 2, 3, 4, 5, 6],
    defaultTier: "CORE",
    minTarget: 5,
    maxTarget: 60,
    supportsRestDays: false,
  },
  {
    activityType: "water",
    title: "Water Intake",
    description: "2.5 L (2,500 ml) or 8 glasses in a consistent daily unit.",
    defaultMethod: "quantity",
    defaultTarget: 2500,
    defaultUnit: "ml",
    defaultIncrement: 250,
    defaultScheduledDays: [0, 1, 2, 3, 4, 5, 6],
    defaultTier: "CORE",
    supportsRestDays: false,
  },
  {
    activityType: "meditation",
    title: "Meditation",
    description: "10 minutes daily (editable 5 – 60 min).",
    defaultMethod: "duration",
    defaultTarget: 10,
    defaultUnit: "min",
    defaultIncrement: 5,
    defaultScheduledDays: [0, 1, 2, 3, 4, 5, 6],
    defaultTier: "CORE",
    minTarget: 5,
    maxTarget: 60,
    supportsRestDays: false,
  },
];

export const TRACKING_METHODS: {
  id: TrackingMethod;
  label: string;
  specLabel: string;
  hint: string;
}[] = [
  {
    id: "checkbox",
    label: "Binary",
    specLabel: "BINARY",
    hint: "Done / Not Done (1-tap)",
  },
  {
    id: "duration",
    label: "Duration",
    specLabel: "DURATION",
    hint: "Minutes against a daily target",
  },
  {
    id: "quantity",
    label: "Numeric (Volume)",
    specLabel: "NUMERIC",
    hint: "ml, L, glasses, pages, km",
  },
  {
    id: "counter",
    label: "Numeric (Count)",
    specLabel: "NUMERIC",
    hint: "Steps, reps, sets with quick +/-",
  },
];

export function defaultTitleForType(type: string): string {
  const match = ACTIVITY_PRESETS.find((p) => p.activityType === type);
  return match?.title ?? "Custom Activity";
}

/**
 * Intermediate-peak recovery pricing curve (INR):
 * Peaks around intermediate streaks (~60 days) while lower at 10 days and 360 days.
 */
export function computeRecoveryPriceInr(streakDays: number): number {
  if (streakDays <= 15) return 29;
  if (streakDays <= 35) return 59;
  if (streakDays <= 90) return 99;
  if (streakDays <= 180) return 79;
  if (streakDays <= 300) return 59;
  return 49;
}

export function getIsoWeekKey(isoDate: string): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dayNum = dt.getUTCDay() || 7;
  dt.setUTCDate(dt.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(dt.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(
    ((dt.getTime() - yearStart.getTime()) / 86400000 + 1) / 7
  );
  return `${dt.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`;
}

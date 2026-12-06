export type ActivityType =
  | "resistance_training"
  | "sunlight"
  | "water"
  | "step_counter"
  | "meditation"
  | "custom";

export type TrackingMethod = "checkbox" | "duration" | "quantity" | "counter";

export type ActivityPreset = {
  activityType: Exclude<ActivityType, "custom">;
  title: string;
  description: string;
  defaultMethod: TrackingMethod;
  defaultTarget: number;
  defaultUnit: string;
  defaultIncrement: number;
  defaultScheduledDays: number[];
};

export const ACTIVITY_PRESETS: ActivityPreset[] = [
  {
    activityType: "resistance_training",
    title: "Resistance Training",
    description: "Scheduled strength sessions with duration or check-off.",
    defaultMethod: "duration",
    defaultTarget: 45,
    defaultUnit: "min",
    defaultIncrement: 15,
    defaultScheduledDays: [1, 3, 5],
  },
  {
    activityType: "sunlight",
    title: "Sunlight Exposure",
    description: "Daily outdoor light against a personal minute goal.",
    defaultMethod: "duration",
    defaultTarget: 15,
    defaultUnit: "min",
    defaultIncrement: 5,
    defaultScheduledDays: [0, 1, 2, 3, 4, 5, 6],
  },
  {
    activityType: "water",
    title: "Water Intake",
    description: "Track hydration with quick-add amounts in ml, L, or glasses.",
    defaultMethod: "quantity",
    defaultTarget: 2500,
    defaultUnit: "ml",
    defaultIncrement: 250,
    defaultScheduledDays: [0, 1, 2, 3, 4, 5, 6],
  },
  {
    activityType: "step_counter",
    title: "Step Counter",
    description: "Log daily steps with quick increments toward your goal.",
    defaultMethod: "counter",
    defaultTarget: 8000,
    defaultUnit: "steps",
    defaultIncrement: 500,
    defaultScheduledDays: [0, 1, 2, 3, 4, 5, 6],
  },
  {
    activityType: "meditation",
    title: "Meditation",
    description: "Record completed sessions with an optional minute target.",
    defaultMethod: "duration",
    defaultTarget: 10,
    defaultUnit: "min",
    defaultIncrement: 5,
    defaultScheduledDays: [0, 1, 2, 3, 4, 5, 6],
  },
];

export const TRACKING_METHODS: {
  id: TrackingMethod;
  label: string;
  hint: string;
}[] = [
  {
    id: "checkbox",
    label: "Check-off",
    hint: "Simple 1-tap done or reschedule",
  },
  {
    id: "duration",
    label: "Duration",
    hint: "Log minutes toward a time goal",
  },
  {
    id: "quantity",
    label: "Quantity",
    hint: "Track ml, glasses, pages, km, etc.",
  },
  {
    id: "counter",
    label: "Counter",
    hint: "Step up/down for steps, reps, or sets",
  },
];

export function defaultTitleForType(type: string): string {
  const match = ACTIVITY_PRESETS.find((p) => p.activityType === type);
  return match?.title ?? "Custom Activity";
}

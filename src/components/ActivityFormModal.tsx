"use client";

import { useState } from "react";
import {
  Brain,
  Droplets,
  Dumbbell,
  Footprints,
  Loader2,
  Plus,
  Sparkles,
  Sun,
  Trash2,
  X,
} from "lucide-react";
import {
  ACTIVITY_PRESETS,
  TRACKING_METHODS,
  type ActivityType,
  type TrackingMethod,
} from "@/lib/activities";

export type EditableCommitment = {
  id: string;
  activity_type: string;
  title: string;
  tracking_method: TrackingMethod;
  scheduled_days: number[];
  daily_target: number | null;
  target_unit: string | null;
  step_increment: number;
};

const DAYS = [
  { label: "M", value: 1 },
  { label: "T", value: 2 },
  { label: "W", value: 3 },
  { label: "T", value: 4 },
  { label: "F", value: 5 },
  { label: "S", value: 6 },
  { label: "S", value: 0 },
];

export function ActivityIcon({
  type,
  className = "w-4 h-4",
}: {
  type: string;
  className?: string;
}) {
  switch (type) {
    case "resistance_training":
      return <Dumbbell className={className} />;
    case "sunlight":
      return <Sun className={className} />;
    case "water":
      return <Droplets className={className} />;
    case "step_counter":
      return <Footprints className={className} />;
    case "meditation":
      return <Brain className={className} />;
    default:
      return <Sparkles className={className} />;
  }
}

export function ActivityFormModal({
  existingTypes,
  editing,
  onClose,
  onSaved,
}: {
  existingTypes: Set<string>;
  editing: EditableCommitment | null;
  onClose: () => void;
  onSaved: () => Promise<void> | void;
}) {
  const [step, setStep] = useState<"menu" | "customize">(
    editing ? "customize" : "menu"
  );
  const [activityType, setActivityType] = useState<ActivityType>(
    (editing?.activity_type as ActivityType) || "custom"
  );
  const [title, setTitle] = useState(editing?.title ?? "");
  const [trackingMethod, setTrackingMethod] = useState<TrackingMethod>(
    editing?.tracking_method ?? "checkbox"
  );
  const [dailyTarget, setDailyTarget] = useState(
    editing?.daily_target ? String(editing.daily_target) : ""
  );
  const [targetUnit, setTargetUnit] = useState(editing?.target_unit ?? "");
  const [stepIncrement, setStepIncrement] = useState(
    editing?.step_increment ? String(editing.step_increment) : "1"
  );
  const [scheduledDays, setScheduledDays] = useState<number[]>(
    editing?.scheduled_days ?? [0, 1, 2, 3, 4, 5, 6]
  );
  const [saving, setSaving] = useState(false);
  const [archiving, setArchiving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function selectPreset(preset: (typeof ACTIVITY_PRESETS)[number]) {
    setActivityType(preset.activityType);
    setTitle(preset.title);
    setTrackingMethod(preset.defaultMethod);
    setDailyTarget(String(preset.defaultTarget));
    setTargetUnit(preset.defaultUnit);
    setStepIncrement(String(preset.defaultIncrement));
    setScheduledDays(preset.defaultScheduledDays);
    setError(null);
    setStep("customize");
  }

  function selectCustom() {
    setActivityType("custom");
    setTitle("");
    setTrackingMethod("checkbox");
    setDailyTarget("1");
    setTargetUnit("times");
    setStepIncrement("1");
    setScheduledDays([0, 1, 2, 3, 4, 5, 6]);
    setError(null);
    setStep("customize");
  }

  function handleMethodChange(next: TrackingMethod) {
    setTrackingMethod(next);
    if (next === "duration") {
      if (!targetUnit || targetUnit === "done" || targetUnit === "times") {
        setTargetUnit("min");
      }
      if (!dailyTarget || dailyTarget === "1") setDailyTarget("20");
      if (stepIncrement === "1") setStepIncrement("5");
    } else if (next === "quantity") {
      if (!targetUnit || targetUnit === "done" || targetUnit === "min") {
        setTargetUnit("ml");
      }
      if (!dailyTarget || dailyTarget === "1") setDailyTarget("1000");
      if (stepIncrement === "1") setStepIncrement("250");
    } else if (next === "counter") {
      if (!targetUnit || targetUnit === "done" || targetUnit === "min") {
        setTargetUnit("reps");
      }
      if (!dailyTarget || dailyTarget === "1") setDailyTarget("50");
      if (stepIncrement === "1") setStepIncrement("10");
    } else {
      setTargetUnit("done");
      setDailyTarget("1");
      setStepIncrement("1");
    }
  }

  function toggleDay(dayVal: number) {
    setScheduledDays((prev) =>
      prev.includes(dayVal)
        ? prev.length > 1
          ? prev.filter((d) => d !== dayVal)
          : prev
        : [...prev, dayVal]
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (title.trim().length < 2) {
      setError("Give this activity a name (at least 2 characters).");
      return;
    }

    setSaving(true);
    try {
      const payload = {
        activityType,
        title: title.trim(),
        trackingMethod,
        dailyTarget:
          trackingMethod === "checkbox"
            ? 1
            : Number.parseFloat(dailyTarget) || null,
        targetUnit:
          trackingMethod === "checkbox" ? "done" : targetUnit.trim() || null,
        stepIncrement:
          trackingMethod === "checkbox"
            ? 1
            : Number.parseFloat(stepIncrement) || 1,
        scheduledDays,
      };

      const res = await fetch(
        editing ? `/api/commitments/${editing.id}` : "/api/commitments",
        {
          method: editing ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      );

      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error || "Could not save activity.");
        setSaving(false);
        return;
      }

      await onSaved();
      onClose();
    } catch {
      setError("Network error while saving activity.");
      setSaving(false);
    }
  }

  async function handleArchive() {
    if (!editing) return;
    const ok = window.confirm(
      `Remove "${editing.title}" from Today? Past logs stay preserved in your Personal Analytics.`
    );
    if (!ok) return;

    setArchiving(true);
    try {
      const res = await fetch(`/api/commitments/${editing.id}`, {
        method: "DELETE",
      });
      if (res.ok) {
        await onSaved();
        onClose();
      } else {
        setError("Could not remove activity.");
      }
    } finally {
      setArchiving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/45 flex items-end justify-center">
      <div className="w-full max-w-[430px] max-h-[88dvh] overflow-y-auto bg-surface rounded-t-3xl border-t border-border p-5 pb-safe space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold">
              {editing
                ? "Customize activity"
                : step === "menu"
                  ? "Add an activity"
                  : "Customize tracking"}
            </h2>
            {!editing && step === "customize" && (
              <button
                type="button"
                onClick={() => setStep("menu")}
                className="text-xs text-accent hover:underline"
              >
                ← Back to activity menu
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1.5 rounded-full hover:bg-surface-muted"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {step === "menu" ? (
          <div className="space-y-2.5">
            {ACTIVITY_PRESETS.map((preset) => {
              const alreadyAdded = existingTypes.has(preset.activityType);
              return (
                <button
                  key={preset.activityType}
                  type="button"
                  disabled={alreadyAdded}
                  onClick={() => selectPreset(preset)}
                  className="w-full text-left flex items-center justify-between gap-3 p-3.5 rounded-2xl border border-border bg-background hover:bg-surface-muted/70 disabled:opacity-45 transition"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-accent-soft text-accent flex items-center justify-center shrink-0">
                      <ActivityIcon type={preset.activityType} />
                    </div>
                    <div>
                      <p className="text-sm font-medium text-foreground">
                        {preset.title}
                      </p>
                      <p className="text-[11px] text-muted">
                        {preset.description}
                      </p>
                    </div>
                  </div>
                  <span className="text-[11px] font-medium text-muted shrink-0">
                    {alreadyAdded ? "Added" : "Select →"}
                  </span>
                </button>
              );
            })}

            <button
              type="button"
              onClick={selectCustom}
              className="w-full text-left flex items-center justify-between gap-3 p-3.5 rounded-2xl border border-dashed border-accent/50 bg-accent-soft/40 hover:bg-accent-soft/70 transition"
            >
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-accent text-white flex items-center justify-center shrink-0">
                  <Plus className="w-4 h-4" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-accent">
                    Add custom activity
                  </p>
                  <p className="text-[11px] text-accent/80">
                    Reading, stretching, journaling, cold plunge — anything you
                    want to track.
                  </p>
                </div>
              </div>
              <span className="text-[11px] font-medium text-accent shrink-0">
                Create →
              </span>
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground block">
                Activity name
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Evening Walk, Reading, Stretching"
                className="w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm focus:outline-none focus:border-foreground"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground block">
                Tracking method
              </label>
              <div className="grid grid-cols-2 gap-2">
                {TRACKING_METHODS.map((m) => {
                  const active = trackingMethod === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => handleMethodChange(m.id)}
                      className={`text-left p-2.5 rounded-xl border transition ${
                        active
                          ? "bg-accent-soft border-accent text-accent"
                          : "bg-background border-border text-foreground"
                      }`}
                    >
                      <p className="text-xs font-semibold">{m.label}</p>
                      <p className="text-[11px] opacity-80 leading-tight mt-0.5">
                        {m.hint}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {trackingMethod !== "checkbox" && (
              <div className="grid grid-cols-3 gap-2">
                <label className="space-y-1">
                  <span className="text-[11px] text-muted block">
                    Daily goal
                  </span>
                  <input
                    type="number"
                    min={1}
                    step="any"
                    required
                    value={dailyTarget}
                    onChange={(e) => setDailyTarget(e.target.value)}
                    className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm font-mono focus:outline-none focus:border-foreground"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] text-muted block">Unit</span>
                  <input
                    type="text"
                    required
                    value={targetUnit}
                    onChange={(e) => setTargetUnit(e.target.value)}
                    placeholder="min / ml / steps"
                    className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm focus:outline-none focus:border-foreground"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] text-muted block">
                    Quick +/-
                  </span>
                  <input
                    type="number"
                    min={1}
                    step="any"
                    required
                    value={stepIncrement}
                    onChange={(e) => setStepIncrement(e.target.value)}
                    className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm font-mono focus:outline-none focus:border-foreground"
                  />
                </label>
              </div>
            )}

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-foreground">
                  Scheduled days
                </span>
                <div className="flex items-center gap-1.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setScheduledDays([0, 1, 2, 3, 4, 5, 6])}
                    className="text-accent hover:underline"
                  >
                    Daily
                  </button>
                  <span className="text-muted">·</span>
                  <button
                    type="button"
                    onClick={() => setScheduledDays([1, 2, 3, 4, 5])}
                    className="text-accent hover:underline"
                  >
                    Weekdays
                  </button>
                  <span className="text-muted">·</span>
                  <button
                    type="button"
                    onClick={() => setScheduledDays([1, 3, 5])}
                    className="text-accent hover:underline"
                  >
                    M·W·F
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-7 gap-1.5">
                {DAYS.map((day) => {
                  const active = scheduledDays.includes(day.value);
                  return (
                    <button
                      key={day.value}
                      type="button"
                      onClick={() => toggleDay(day.value)}
                      className={`py-2 rounded-xl text-xs font-medium border transition ${
                        active
                          ? "bg-accent text-white border-accent"
                          : "bg-background text-muted border-border"
                      }`}
                    >
                      {day.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {error && (
              <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl p-2.5">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={saving}
              className="w-full py-3 rounded-xl bg-foreground text-background text-sm font-medium inline-flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              {editing ? "Save changes" : "Add to Today"}
            </button>

            {editing && (
              <button
                type="button"
                disabled={archiving}
                onClick={() => void handleArchive()}
                className="w-full py-2.5 rounded-xl border border-red-200 bg-red-50/60 text-red-700 text-xs font-medium inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                {archiving ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Trash2 className="w-3.5 h-3.5" />
                )}
                Remove from Today (keeps analytics history)
              </button>
            )}
          </form>
        )}
      </div>
    </div>
  );
}

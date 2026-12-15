"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import {
  Brain,
  Droplets,
  Dumbbell,
  Footprints,
  Loader2,
  Lock,
  Plus,
  Sparkles,
  Sun,
  Trash2,
  X,
} from "lucide-react";
import {
  ACTIVITY_PRESETS,
  MAX_ACTIVE_CUSTOM_ACTIVITIES,
  MAX_ACTIVITY_NAME_LENGTH,
  TRACKING_METHODS,
  type ActivityTier,
  type ActivityType,
  type TrackingMethod,
} from "@/lib/activities";
import { ConfirmSheet } from "@/components/ConfirmSheet";
import type { PendingChangePayload } from "@/lib/gamification";

export type EditableCommitment = {
  id: string;
  activity_type: string;
  title: string;
  tracking_method: TrackingMethod;
  tier: ActivityTier;
  scheduled_days: number[];
  daily_target: number | null;
  target_unit: string | null;
  step_increment: number;
  effective_from_date?: string | null;
  pending_changes?: PendingChangePayload | null;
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
  localDate,
  existingTypes,
  activeCustomCount,
  editing,
  onClose,
  onSaved,
}: {
  localDate: string;
  existingTypes: Set<string>;
  activeCustomCount: number;
  editing: EditableCommitment | null;
  onClose: () => void;
  onSaved: (notice?: string) => Promise<void> | void;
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
  const [tier, setTier] = useState<ActivityTier>(editing?.tier ?? "CORE");
  const [includeToday, setIncludeToday] = useState(true);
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
  const [confirmArchiveMode, setConfirmArchiveMode] = useState<
    "normal" | "force" | null
  >(null);
  const [error, setError] = useState<string | null>(null);

  const customLimitReached = activeCustomCount >= MAX_ACTIVE_CUSTOM_ACTIVITIES;

  function selectPreset(preset: (typeof ACTIVITY_PRESETS)[number]) {
    setActivityType(preset.activityType);
    setTitle(preset.title);
    setTrackingMethod(preset.defaultMethod);
    setTier(preset.defaultTier);
    setIncludeToday(true);
    setDailyTarget(String(preset.defaultTarget));
    setTargetUnit(preset.defaultUnit);
    setStepIncrement(String(preset.defaultIncrement));
    setScheduledDays(preset.defaultScheduledDays);
    setError(null);
    setStep("customize");
  }

  function selectCustom() {
    if (customLimitReached) return;
    setActivityType("custom");
    setTitle("");
    setTrackingMethod("checkbox");
    setTier("BONUS");
    setIncludeToday(true);
    setDailyTarget("1");
    setTargetUnit("done");
    setStepIncrement("1");
    setScheduledDays([0, 1, 2, 3, 4, 5, 6]);
    setError(null);
    setStep("customize");
  }

  function handleMethodChange(next: TrackingMethod) {
    setTrackingMethod(next);
    if (next === "duration") {
      if (!targetUnit || targetUnit === "done" || targetUnit === "session") {
        setTargetUnit("min");
      }
      if (!dailyTarget || dailyTarget === "1") setDailyTarget("15");
      if (stepIncrement === "1") setStepIncrement("5");
    } else if (next === "quantity") {
      if (!targetUnit || targetUnit === "done" || targetUnit === "min") {
        setTargetUnit("ml");
      }
      if (!dailyTarget || dailyTarget === "1") setDailyTarget("2500");
      if (stepIncrement === "1") setStepIncrement("250");
    } else if (next === "counter") {
      if (!targetUnit || targetUnit === "done" || targetUnit === "min") {
        setTargetUnit("steps");
      }
      if (!dailyTarget || dailyTarget === "1") setDailyTarget("10000");
      if (stepIncrement === "1") setStepIncrement("1000");
    } else {
      setTargetUnit("session");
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
        title: title.trim().slice(0, MAX_ACTIVITY_NAME_LENGTH),
        trackingMethod,
        tier,
        dailyTarget:
          trackingMethod === "checkbox"
            ? 1
            : Number.parseFloat(dailyTarget) || null,
        targetUnit:
          trackingMethod === "checkbox" ? "session" : targetUnit.trim() || null,
        stepIncrement:
          trackingMethod === "checkbox"
            ? 1
            : Number.parseFloat(stepIncrement) || 1,
        scheduledDays,
        localDate,
        includeToday,
      };

      const res = await fetch(
        editing ? `/api/commitments/${editing.id}` : "/api/commitments",
        {
          method: editing ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      );

      const data = (await res.json()) as {
        error?: string;
        message?: string;
      };
      if (!res.ok) {
        setError(data.error || "Could not save activity.");
        setSaving(false);
        return;
      }

      await onSaved(data.message);
      onClose();
    } catch {
      setError("Network error while saving activity.");
      setSaving(false);
    }
  }

  async function handleArchive(force = false) {
    if (!editing) return;

    setArchiving(true);
    try {
      const qs = `?date=${encodeURIComponent(localDate)}${force ? "&force=1" : ""}`;
      const res = await fetch(`/api/commitments/${editing.id}${qs}`, {
        method: "DELETE",
      });
      const data = (await res.json()) as { error?: string; message?: string };
      if (res.ok) {
        setConfirmArchiveMode(null);
        await onSaved(data.message);
        onClose();
      } else {
        setConfirmArchiveMode(null);
        setError(data.error || "Could not remove activity.");
      }
    } finally {
      setArchiving(false);
    }
  }

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.16 }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-end justify-center"
    >
      <motion.div
        initial={{ y: "100%" }}
        animate={{ y: 0 }}
        exit={{ y: "100%" }}
        transition={{ type: "spring", stiffness: 400, damping: 25 }}
        className="w-full max-w-[430px] max-h-[90dvh] overflow-y-auto bg-surface rounded-t-3xl border-t-2 border-border p-5 pb-safe space-y-4"
      >
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold">
              {editing
                ? "Customize activity"
                : step === "menu"
                  ? "Activity templates"
                  : "Configure commitment"}
            </h2>
            {!editing && step === "customize" && (
              <button
                type="button"
                onClick={() => setStep("menu")}
                className="text-xs text-accent hover:underline"
              >
                ← Back to templates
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
            <p className="text-xs text-muted leading-relaxed">
              Choose at least 2 <strong className="text-foreground">Core</strong>{" "}
              activities for your Daily Counter, or add optional{" "}
              <strong className="text-foreground">Bonus</strong> habits for extra
              XP.
            </p>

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
                    <div className="w-9 h-9 rounded-xl bg-grid-blue-soft text-grid-blue flex items-center justify-center shrink-0">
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
              disabled={customLimitReached}
              onClick={selectCustom}
              className="w-full text-left flex items-center justify-between gap-3 p-3.5 rounded-2xl border border-dashed border-grid-blue/50 bg-grid-blue-soft/40 hover:bg-grid-blue-soft/70 disabled:opacity-45 transition"
            >
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-grid-blue text-white flex items-center justify-center shrink-0">
                  <Plus className="w-4 h-4" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-grid-blue">
                    Add custom activity ({activeCustomCount}/
                    {MAX_ACTIVE_CUSTOM_ACTIVITIES})
                  </p>
                  <p className="text-[11px] text-muted">
                    {customLimitReached
                      ? "Max 3 active custom activities reached to stay focused."
                      : "Read 20 pages, No sugar, Stretching — Core or Bonus."}
                  </p>
                </div>
              </div>
              {!customLimitReached && (
                <span className="text-[11px] font-medium text-grid-blue shrink-0">
                  Create →
                </span>
              )}
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-foreground">
                  Activity name
                </label>
                <span className="font-mono text-[10px] text-muted">
                  {title.length}/{MAX_ACTIVITY_NAME_LENGTH}
                </span>
              </div>
              <input
                type="text"
                required
                maxLength={MAX_ACTIVITY_NAME_LENGTH}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Read 20 pages, No sugar"
                className="w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-base focus:outline-none focus:border-foreground"
              />
            </div>

            {/* Tier Selector: CORE vs BONUS */}
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground block">
                Commitment tier
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setTier("CORE")}
                  className={`text-left p-3 rounded-xl border transition ${
                    tier === "CORE"
                      ? "bg-grid-blue-soft border-grid-blue text-grid-blue"
                      : "bg-background border-border text-foreground"
                  }`}
                >
                  <p className="text-xs font-semibold">Core · +10 XP</p>
                  <p className="text-[11px] opacity-80 leading-tight mt-0.5">
                    Required on scheduled days to advance your streak.
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setTier("BONUS")}
                  className={`text-left p-3 rounded-xl border transition ${
                    tier === "BONUS"
                      ? "bg-accent-soft border-accent text-accent"
                      : "bg-background border-border text-foreground"
                  }`}
                >
                  <p className="text-xs font-semibold">Bonus · +5 XP</p>
                  <p className="text-[11px] opacity-80 leading-tight mt-0.5">
                    Optional boost. Never breaks your streak if missed.
                  </p>
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground block">
                Tracking type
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
                    Daily target
                  </span>
                  <input
                    type="number"
                    min={1}
                    step="any"
                    required
                    value={dailyTarget}
                    onChange={(e) => setDailyTarget(e.target.value)}
                    className="w-full rounded-xl border border-border bg-background px-3 py-2 text-base font-mono focus:outline-none focus:border-foreground"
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
                    className="w-full rounded-xl border border-border bg-background px-3 py-2 text-base focus:outline-none focus:border-foreground"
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
                    className="w-full rounded-xl border border-border bg-background px-3 py-2 text-base font-mono focus:outline-none focus:border-foreground"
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
                    className="text-grid-blue hover:underline"
                  >
                    Daily
                  </button>
                  <span className="text-muted">·</span>
                  <button
                    type="button"
                    onClick={() => setScheduledDays([1, 2, 3, 4, 5])}
                    className="text-grid-blue hover:underline"
                  >
                    Weekdays
                  </button>
                  <span className="text-muted">·</span>
                  <button
                    type="button"
                    onClick={() => setScheduledDays([1, 3, 5])}
                    className="text-grid-blue hover:underline"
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
                          ? "bg-grid-blue text-white border-grid-blue"
                          : "bg-background text-muted border-border"
                      }`}
                    >
                      {day.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {!editing && tier === "CORE" && (
              <label className="flex items-center justify-between gap-3 rounded-xl bg-surface-muted border border-border px-3.5 py-2.5 text-xs cursor-pointer">
                <span>
                  <strong className="text-foreground block">
                    Include in today&apos;s checklist
                  </strong>
                  <span className="text-[11px] text-muted">
                    Turn off to start cleanly tomorrow at 00:00 (T+1).
                  </span>
                </span>
                <input
                  type="checkbox"
                  checked={includeToday}
                  onChange={(e) => setIncludeToday(e.target.checked)}
                  className="w-4 h-4 accent-grid-blue"
                />
              </label>
            )}

            {editing && editing.tier === "CORE" && (
              <p className="text-[11px] text-muted bg-surface-muted rounded-xl px-3 py-2 flex items-start gap-2 leading-relaxed">
                <Lock className="w-3.5 h-3.5 shrink-0 mt-0.5 text-grid-blue" />
                <span>
                  <strong>T+1 Lock:</strong> Lowering a Core target, switching
                  to Bonus, or removing today takes effect tomorrow at 00:00 so
                  today&apos;s streak stays honest.
                </span>
              </p>
            )}

            {error && (
              <p className="text-xs text-red-700 bg-red-50 border border-red-200 dark:bg-red-950/40 dark:border-red-900/60 dark:text-red-300 rounded-xl p-2.5">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={saving}
              className="duo-btn-blue w-full py-3 text-sm inline-flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              {editing ? "Save changes" : "Save commitment"}
            </button>

            {editing && (
              <div className="space-y-2">
                <button
                  type="button"
                  disabled={archiving}
                  onClick={() => setConfirmArchiveMode("normal")}
                  className="w-full py-2.5 rounded-xl border border-red-200 bg-red-50/60 text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300 text-xs font-medium inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  {archiving ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="w-3.5 h-3.5" />
                  )}
                  Remove from Today (keeps analytics history)
                </button>
                {editing.pending_changes?.active === false && (
                  <button
                    type="button"
                    disabled={archiving}
                    onClick={() => setConfirmArchiveMode("force")}
                    className="w-full py-2 rounded-xl text-[11px] font-medium text-red-600 dark:text-red-400 hover:underline disabled:opacity-50"
                  >
                    Remove immediately instead (resets active streak)
                  </button>
                )}
              </div>
            )}
          </form>
        )}
      </motion.div>

      <ConfirmSheet
        open={Boolean(confirmArchiveMode && editing)}
        title={
          confirmArchiveMode === "force"
            ? `Force-remove "${editing?.title ?? ""}" now?`
            : `Remove "${editing?.title ?? ""}" from Today?`
        }
        description={
          confirmArchiveMode === "force"
            ? "Removing an established Core habit immediately resets your active streak to 0. Your past analytics stay preserved."
            : "This activity leaves your daily checklist (effective T+1 if locked today) while preserving all past analytics history."
        }
        confirmLabel={
          confirmArchiveMode === "force" ? "Force remove" : "Remove habit"
        }
        busy={archiving}
        onCancel={() => setConfirmArchiveMode(null)}
        onConfirm={() => handleArchive(confirmArchiveMode === "force")}
      />
    </motion.div>
  );
}

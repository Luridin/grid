"use client";

import { useEffect, useState } from "react";
import {
  Activity,
  Award,
  Clock,
  Flame,
  Loader2,
  Lock,
  ShieldCheck,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import { ActivityIcon } from "@/components/ActivityFormModal";
import { getCached, setCached } from "@/lib/client-cache";

type HeatmapCell = {
  date: string;
  dow: number;
  dueCount: number;
  completedCount: number;
  xpEarned: number;
  status:
    | "COMPLETED"
    | "RECOVERED"
    | "PARTIAL"
    | "REST_DAY"
    | "MISSED"
    | "PENDING";
};

type WeeklyPoint = {
  label: string;
  completed: number;
  xp: number;
};

type ActivityStat = {
  id: string;
  activityType: string;
  title: string;
  tier: "CORE" | "BONUS";
  active: boolean;
  trackingMethod: string;
  dailyTarget: number | null;
  targetUnit: string | null;
  totalCompletedDays: number;
  currentStreak: number;
  scheduled30d: number;
  completed30d: number;
  consistency30d: number;
  totalMinutes: number;
  avgMinutes: number;
  totalAmount: number;
  avgAmount: number;
};

type AnalyticsPayload = {
  authenticated: boolean;
  overview: {
    currentStreak: number;
    bestStreak: number;
    totalXp: number;
    streakState: string;
    totalSessionsCompleted: number;
    totalActiveDays: number;
    totalActiveMinutes: number;
    consistency30d: number;
    activeActivitiesCount: number;
  };
  heatmap28d: HeatmapCell[];
  weeklyTrend: WeeklyPoint[];
  activityBreakdown: ActivityStat[];
};

function formatDurationTotal(minutes: number) {
  if (minutes < 60) return `${minutes}m`;
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return mins > 0 ? `${hrs}h ${mins}m` : `${hrs}h`;
}

export function PersonalAnalyticsPanel({
  localDate,
  refreshKey,
}: {
  localDate: string;
  refreshKey: number;
}) {
  const cached = getCached<AnalyticsPayload>("analytics");
  const [loading, setLoading] = useState(!cached);
  const [data, setData] = useState<AnalyticsPayload | null>(cached ?? null);

  useEffect(() => {
    if (!localDate) return;
    let active = true;
    fetch(`/api/analytics?date=${encodeURIComponent(localDate)}`, {
      cache: "no-store",
    })
      .then((res) => res.json() as Promise<AnalyticsPayload>)
      .then((json) => {
        if (active && json.authenticated) {
          setCached("analytics", json);
          setData(json);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [localDate, refreshKey]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16 text-xs text-muted gap-2">
        <Loader2 className="w-4 h-4 animate-spin text-grid-blue" />
        Building your personal analytics...
      </div>
    );
  }

  if (!data) {
    return (
      <div className="bg-surface border border-border rounded-2xl p-6 text-center text-xs text-muted">
        Start logging activities in Today to populate your personal analytics.
      </div>
    );
  }

  const { overview, heatmap28d, weeklyTrend, activityBreakdown } = data;
  const maxWeeklyCompleted = Math.max(
    1,
    ...weeklyTrend.map((w) => w.completed)
  );

  return (
    <div className="space-y-4">
      {/* Privacy & XP Banner */}
      <div className="flex items-center justify-between px-1 text-[11px] text-muted">
        <span className="inline-flex items-center gap-1.5">
          <Lock className="w-3 h-3 text-grid-blue" />
          Private profile — no public leaderboards
        </span>
        <span className="inline-flex items-center gap-1 font-mono font-semibold text-grid-blue">
          <Sparkles className="w-3 h-3" />
          {overview.totalXp.toLocaleString()} XP
        </span>
      </div>

      {/* Top 4 KPI Tiles */}
      <section className="grid grid-cols-2 gap-2.5">
        <div className="bg-surface border border-border rounded-2xl p-3.5 space-y-1">
          <p className="text-[11px] text-muted inline-flex items-center gap-1">
            <Flame className="w-3.5 h-3.5 text-grid-blue" />
            Current streak
          </p>
          <p className="text-2xl font-semibold font-mono">
            {overview.currentStreak}
            <span className="text-xs font-normal text-muted ml-1">days</span>
          </p>
          <p className="text-[11px] text-muted">
            Longest: {overview.bestStreak}d (rest-day safe)
          </p>
        </div>

        <div className="bg-surface border border-border rounded-2xl p-3.5 space-y-1">
          <p className="text-[11px] text-muted inline-flex items-center gap-1">
            <TrendingUp className="w-3.5 h-3.5 text-grid-blue" />
            30-day consistency
          </p>
          <p className="text-2xl font-semibold font-mono">
            {Math.round(overview.consistency30d * 100)}%
          </p>
          <p className="text-[11px] text-muted">
            {overview.activeActivitiesCount} active{" "}
            {overview.activeActivitiesCount === 1 ? "habit" : "habits"}
          </p>
        </div>

        <div className="bg-surface border border-border rounded-2xl p-3.5 space-y-1">
          <p className="text-[11px] text-muted inline-flex items-center gap-1">
            <Award className="w-3.5 h-3.5 text-grid-blue" />
            Total logged
          </p>
          <p className="text-2xl font-semibold font-mono">
            {overview.totalSessionsCompleted}
          </p>
          <p className="text-[11px] text-muted">
            {overview.totalActiveDays} active{" "}
            {overview.totalActiveDays === 1 ? "day" : "days"}
          </p>
        </div>

        <div className="bg-surface border border-border rounded-2xl p-3.5 space-y-1">
          <p className="text-[11px] text-muted inline-flex items-center gap-1">
            <Clock className="w-3.5 h-3.5 text-grid-blue" />
            Active time
          </p>
          <p className="text-2xl font-semibold font-mono">
            {formatDurationTotal(overview.totalActiveMinutes)}
          </p>
          <p className="text-[11px] text-muted">Duration total</p>
        </div>
      </section>

      {/* 28-Day Honest History Grid (Spec §4.1 exact tile states) */}
      <section className="bg-surface border border-border rounded-2xl p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold">28-Day History Grid</h2>
          <span className="text-[11px] text-muted">Honest history</span>
        </div>

        <div className="grid grid-cols-7 gap-1.5">
          {heatmap28d.map((cell) => {
            const tileClass =
              cell.status === "COMPLETED" || cell.status === "RECOVERED"
                ? "bg-grid-blue text-white border-grid-blue"
                : cell.status === "PARTIAL"
                  ? "bg-muted/25 text-foreground border-muted/40"
                  : cell.status === "REST_DAY"
                    ? "bg-transparent text-muted border-dashed border-border"
                    : cell.status === "MISSED"
                      ? "bg-surface-muted/80 text-muted/60 border-border"
                      : "bg-background text-muted border-border";
            return (
              <div
                key={cell.date}
                title={`${cell.date} · ${cell.status} (${cell.completedCount}/${cell.dueCount} core · +${cell.xpEarned} XP)`}
                className={`relative aspect-square rounded-lg border flex flex-col items-center justify-center text-[10px] font-mono ${tileClass}`}
              >
                <span>{Number(cell.date.slice(8))}</span>
                {cell.status === "RECOVERED" && (
                  <ShieldCheck
                    aria-label="Recovered day"
                    className="w-2.5 h-2.5 absolute bottom-0.5 right-0.5 text-white/95"
                  />
                )}
                {cell.status === "REST_DAY" && (
                  <span className="w-1 h-1 rounded-full bg-muted/60 mt-0.5" />
                )}
              </div>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-muted pt-1">
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-sm bg-grid-blue inline-block" />
            Completed
          </span>
          <span className="inline-flex items-center gap-1">
            <ShieldCheck className="w-3 h-3 text-grid-blue" />
            Recovered
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-sm bg-muted/30 inline-block" />
            Partial
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-sm border border-dashed border-border inline-block" />
            Rest Day
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-sm bg-surface-muted border border-border inline-block" />
            Missed
          </span>
        </div>
      </section>

      {/* 4-Week Momentum & XP */}
      <section className="bg-surface border border-border rounded-2xl p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold inline-flex items-center gap-1.5">
            <Activity className="w-4 h-4 text-grid-blue" />
            Weekly trend
          </h2>
          <span className="text-[11px] text-muted">Logs &amp; XP / week</span>
        </div>

        <div className="grid grid-cols-4 gap-3 items-end h-32 pt-2">
          {weeklyTrend.map((wk) => {
            const heightPct = Math.max(
              10,
              Math.round((wk.completed / maxWeeklyCompleted) * 100)
            );
            return (
              <div
                key={wk.label}
                className="flex flex-col items-center gap-1 h-full justify-end"
              >
                <span className="font-mono text-[11px] font-medium text-foreground">
                  {wk.completed}
                </span>
                <div className="w-full bg-surface-muted rounded-lg h-16 flex items-end overflow-hidden">
                  <div
                    className="w-full bg-grid-blue rounded-lg transition-all"
                    style={{ height: `${heightPct}%` }}
                  />
                </div>
                <span className="text-[10px] text-muted">{wk.label}</span>
                <span className="font-mono text-[9px] text-grid-blue">
                  +{wk.xp} XP
                </span>
              </div>
            );
          })}
        </div>
      </section>

      {/* Per-Activity Breakdown */}
      <section className="space-y-2.5">
        <h2 className="text-sm font-semibold px-1">Activity breakdown</h2>
        {activityBreakdown.length === 0 ? (
          <p className="text-xs text-muted px-1">No activities tracked yet.</p>
        ) : (
          activityBreakdown.map((item) => {
            const pct30 = Math.round(item.consistency30d * 100);
            return (
              <div
                key={item.id}
                className="bg-surface border border-border rounded-2xl p-4 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-xl bg-grid-blue-soft text-grid-blue flex items-center justify-center shrink-0">
                      <ActivityIcon type={item.activityType} />
                    </div>
                    <div>
                      <p className="text-sm font-semibold leading-tight flex items-center gap-1.5 flex-wrap">
                        <span>{item.title}</span>
                        <span
                          className={`text-[10px] font-medium px-1.5 py-0.5 rounded-full ${
                            item.tier === "CORE"
                              ? "bg-grid-blue-soft text-grid-blue"
                              : "bg-accent-soft text-accent"
                          }`}
                        >
                          {item.tier}
                        </span>
                        {!item.active && (
                          <span className="text-[10px] font-normal text-muted bg-surface-muted px-1.5 py-0.5 rounded-full">
                            Archived
                          </span>
                        )}
                      </p>
                      <p className="text-[11px] text-muted">
                        {item.totalCompletedDays} total{" "}
                        {item.totalCompletedDays === 1 ? "day" : "days"} ·{" "}
                        {item.currentStreak}d streak
                      </p>
                    </div>
                  </div>
                  <span className="font-mono text-xs font-semibold text-grid-blue">
                    {pct30}%
                  </span>
                </div>

                <div className="h-1.5 w-full rounded-full bg-surface-muted overflow-hidden">
                  <div
                    className="h-full bg-grid-blue rounded-full transition-all"
                    style={{ width: `${pct30}%` }}
                  />
                </div>

                <div className="flex items-center justify-between text-[11px] text-muted">
                  <span>
                    30d: {item.completed30d}/{item.scheduled30d} scheduled
                  </span>
                  {item.trackingMethod === "duration" &&
                    item.totalMinutes > 0 && (
                      <span className="font-mono text-foreground/80">
                        {formatDurationTotal(item.totalMinutes)} total · avg{" "}
                        {item.avgMinutes}m
                      </span>
                    )}
                  {(item.trackingMethod === "quantity" ||
                    item.trackingMethod === "counter") &&
                    item.totalAmount > 0 && (
                      <span className="font-mono text-foreground/80">
                        {item.totalAmount.toLocaleString()} {item.targetUnit}{" "}
                        total · avg {item.avgAmount.toLocaleString()}
                      </span>
                    )}
                </div>
              </div>
            );
          })
        )}
      </section>
    </div>
  );
}

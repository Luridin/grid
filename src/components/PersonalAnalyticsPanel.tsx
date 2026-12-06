"use client";

import { useEffect, useState } from "react";
import {
  Activity,
  Award,
  Clock,
  Flame,
  Loader2,
  Lock,
  TrendingUp,
} from "lucide-react";
import { ActivityIcon } from "@/components/ActivityFormModal";

type HeatmapCell = {
  date: string;
  dow: number;
  dueCount: number;
  completedCount: number;
  ratio: number;
  status: "complete" | "partial" | "missed" | "rest" | "pending";
};

type WeeklyPoint = {
  label: string;
  completed: number;
  scheduled: number;
  rate: number;
};

type ActivityStat = {
  id: string;
  activityType: string;
  title: string;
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
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<AnalyticsPayload | null>(null);

  useEffect(() => {
    if (!localDate) return;
    let active = true;
    fetch(`/api/analytics?date=${encodeURIComponent(localDate)}`, {
      cache: "no-store",
    })
      .then((res) => res.json() as Promise<AnalyticsPayload>)
      .then((json) => {
        if (active && json.authenticated) {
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
        <Loader2 className="w-4 h-4 animate-spin text-accent" />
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
      {/* Privacy note */}
      <div className="flex items-center justify-between px-1 text-[11px] text-muted">
        <span className="inline-flex items-center gap-1.5">
          <Lock className="w-3 h-3 text-accent" />
          Private personal analytics — only visible to you
        </span>
        <span className="font-mono">
          {overview.totalActiveDays} active{" "}
          {overview.totalActiveDays === 1 ? "day" : "days"}
        </span>
      </div>

      {/* Top 4 KPI Tiles */}
      <section className="grid grid-cols-2 gap-2.5">
        <div className="bg-surface border border-border rounded-2xl p-3.5 space-y-1">
          <p className="text-[11px] text-muted inline-flex items-center gap-1">
            <Flame className="w-3.5 h-3.5 text-accent" />
            Current streak
          </p>
          <p className="text-2xl font-semibold font-mono">
            {overview.currentStreak}
            <span className="text-xs font-normal text-muted ml-1">days</span>
          </p>
          <p className="text-[11px] text-muted">
            Best: {overview.bestStreak}d (rest-day safe)
          </p>
        </div>

        <div className="bg-surface border border-border rounded-2xl p-3.5 space-y-1">
          <p className="text-[11px] text-muted inline-flex items-center gap-1">
            <TrendingUp className="w-3.5 h-3.5 text-accent" />
            30-day consistency
          </p>
          <p className="text-2xl font-semibold font-mono">
            {Math.round(overview.consistency30d * 100)}%
          </p>
          <p className="text-[11px] text-muted">
            Across {overview.activeActivitiesCount} active{" "}
            {overview.activeActivitiesCount === 1 ? "habit" : "habits"}
          </p>
        </div>

        <div className="bg-surface border border-border rounded-2xl p-3.5 space-y-1">
          <p className="text-[11px] text-muted inline-flex items-center gap-1">
            <Award className="w-3.5 h-3.5 text-accent" />
            Total logged
          </p>
          <p className="text-2xl font-semibold font-mono">
            {overview.totalSessionsCompleted}
          </p>
          <p className="text-[11px] text-muted">Completed activity logs</p>
        </div>

        <div className="bg-surface border border-border rounded-2xl p-3.5 space-y-1">
          <p className="text-[11px] text-muted inline-flex items-center gap-1">
            <Clock className="w-3.5 h-3.5 text-accent" />
            Active time
          </p>
          <p className="text-2xl font-semibold font-mono">
            {formatDurationTotal(overview.totalActiveMinutes)}
          </p>
          <p className="text-[11px] text-muted">Logged duration total</p>
        </div>
      </section>

      {/* 28-Day Grid Heatmap */}
      <section className="bg-surface border border-border rounded-2xl p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold">Last 28 days</h2>
          <div className="flex items-center gap-2 text-[10px] text-muted">
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-sm bg-accent inline-block" />
              Done
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-sm bg-accent/40 inline-block" />
              Partial
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-sm bg-surface-muted border border-border inline-block" />
              Rest/Missed
            </span>
          </div>
        </div>

        <div className="grid grid-cols-7 gap-1.5">
          {heatmap28d.map((cell) => {
            const bgClass =
              cell.status === "complete"
                ? "bg-accent text-white border-accent"
                : cell.status === "partial"
                  ? "bg-accent/35 text-foreground border-accent/40"
                  : cell.status === "missed"
                    ? "bg-red-50 text-red-700/70 border-red-200/70"
                    : "bg-surface-muted/70 text-muted border-border/70";
            return (
              <div
                key={cell.date}
                title={`${cell.date}: ${cell.completedCount}/${cell.dueCount} (${cell.status})`}
                className={`aspect-square rounded-lg border flex items-center justify-center text-[10px] font-mono ${bgClass}`}
              >
                {Number(cell.date.slice(8))}
              </div>
            );
          })}
        </div>
      </section>

      {/* 4-Week Momentum */}
      <section className="bg-surface border border-border rounded-2xl p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold inline-flex items-center gap-1.5">
            <Activity className="w-4 h-4 text-accent" />
            Weekly trend
          </h2>
          <span className="text-[11px] text-muted">Completed logs / week</span>
        </div>

        <div className="grid grid-cols-4 gap-3 items-end h-28 pt-2">
          {weeklyTrend.map((wk) => {
            const heightPct = Math.max(
              10,
              Math.round((wk.completed / maxWeeklyCompleted) * 100)
            );
            return (
              <div
                key={wk.label}
                className="flex flex-col items-center gap-1.5 h-full justify-end"
              >
                <span className="font-mono text-[11px] font-medium text-foreground">
                  {wk.completed}
                </span>
                <div className="w-full bg-surface-muted rounded-lg h-16 flex items-end overflow-hidden">
                  <div
                    className="w-full bg-accent rounded-lg transition-all"
                    style={{ height: `${heightPct}%` }}
                  />
                </div>
                <span className="text-[10px] text-muted">{wk.label}</span>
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
                    <div className="w-8 h-8 rounded-xl bg-accent-soft text-accent flex items-center justify-center shrink-0">
                      <ActivityIcon type={item.activityType} />
                    </div>
                    <div>
                      <p className="text-sm font-semibold leading-tight">
                        {item.title}
                        {!item.active && (
                          <span className="ml-1.5 text-[10px] font-normal text-muted bg-surface-muted px-1.5 py-0.5 rounded-full">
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
                  <span className="font-mono text-xs font-semibold text-accent">
                    {pct30}%
                  </span>
                </div>

                <div className="h-1.5 w-full rounded-full bg-surface-muted overflow-hidden">
                  <div
                    className="h-full bg-accent rounded-full transition-all"
                    style={{ width: `${pct30}%` }}
                  />
                </div>

                <div className="flex items-center justify-between text-[11px] text-muted">
                  <span>
                    30d: {item.completed30d}/{item.scheduled30d} scheduled
                  </span>
                  {item.trackingMethod === "duration" && item.totalMinutes > 0 && (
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

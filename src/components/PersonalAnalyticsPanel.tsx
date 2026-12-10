"use client";

import { useEffect, useState } from "react";
import { Loader2, ShieldCheck } from "lucide-react";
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
      <div className="flex items-center justify-center py-20 text-xs text-muted gap-2">
        <Loader2 className="w-4 h-4 animate-spin text-grid-blue" />
        Loading analytics...
      </div>
    );
  }

  if (!data) {
    return (
      <div className="club-panel p-8 text-center text-xs text-muted">
        Log your first session to unlock telemetry.
      </div>
    );
  }

  const { overview, heatmap28d, weeklyTrend, activityBreakdown } = data;
  const maxWeeklyCompleted = Math.max(
    1,
    ...weeklyTrend.map((w) => w.completed)
  );
  const consistencyPct = Math.round(overview.consistency30d * 100);

  return (
    <div className="space-y-5">
      {/* Obsidian Telemetry Hero */}
      <section className="rounded-3xl bg-obsidian text-white bg-dot-grid-dark p-5 border border-white/10 shadow-[0_14px_32px_rgba(11,13,17,0.22)] space-y-5">
        <div className="flex items-start justify-between">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-white/55">
              30-Day Consistency
            </p>
            <p className="text-5xl font-bold font-mono tracking-[-0.04em] mt-1 leading-none">
              {consistencyPct}
              <span className="text-xl text-white/55 font-normal ml-0.5">
                %
              </span>
            </p>
          </div>
          <div className="text-right">
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-white/55">
              Total XP
            </p>
            <p className="text-xl font-bold font-mono text-[#60a5fa] mt-1">
              {overview.totalXp.toLocaleString()}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3 pt-4 border-t border-white/10">
          <div>
            <p className="text-[10px] uppercase tracking-[0.12em] text-white/50">
              Best Streak
            </p>
            <p className="font-mono text-lg font-bold mt-0.5">
              {overview.bestStreak}d
            </p>
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-[0.12em] text-white/50">
              Sessions
            </p>
            <p className="font-mono text-lg font-bold mt-0.5">
              {overview.totalSessionsCompleted}
            </p>
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-[0.12em] text-white/50">
              Active Time
            </p>
            <p className="font-mono text-lg font-bold mt-0.5">
              {formatDurationTotal(overview.totalActiveMinutes)}
            </p>
          </div>
        </div>
      </section>

      {/* 28-Day Contribution Matrix */}
      <section className="club-panel p-4 space-y-3.5">
        <div className="flex items-center justify-between">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">
            28-Day Grid
          </p>
          <span className="font-mono text-[11px] text-muted">
            {overview.totalActiveDays} active days
          </span>
        </div>

        <div className="grid grid-cols-7 gap-1.5">
          {heatmap28d.map((cell) => {
            const tileClass =
              cell.status === "COMPLETED" || cell.status === "RECOVERED"
                ? "bg-grid-blue text-white border-grid-blue"
                : cell.status === "PARTIAL"
                  ? "bg-grid-blue/25 text-foreground border-grid-blue/30"
                  : cell.status === "REST_DAY"
                    ? "bg-transparent text-muted/70 border-dashed border-border"
                    : cell.status === "MISSED"
                      ? "bg-surface-muted text-muted/50 border-transparent"
                      : "bg-surface-muted/50 text-muted border-border";
            return (
              <div
                key={cell.date}
                title={`${cell.date} · ${cell.status} (${cell.completedCount}/${cell.dueCount})`}
                className={`relative aspect-square rounded-lg border flex items-center justify-center text-[10px] font-mono ${tileClass}`}
              >
                <span>{Number(cell.date.slice(8))}</span>
                {cell.status === "RECOVERED" && (
                  <ShieldCheck
                    aria-label="Recovered"
                    className="w-2.5 h-2.5 absolute bottom-0.5 right-0.5 text-white"
                  />
                )}
              </div>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-[10px] text-muted pt-0.5">
          <span className="inline-flex items-center gap-1">
            <span className="w-2 h-2 rounded-xs bg-grid-blue inline-block" />
            Done
          </span>
          <span className="inline-flex items-center gap-1">
            <ShieldCheck className="w-3 h-3 text-grid-blue" />
            Recovered
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2 h-2 rounded-xs bg-grid-blue/30 inline-block" />
            Partial
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2 h-2 rounded-xs border border-dashed border-border inline-block" />
            Rest
          </span>
        </div>
      </section>

      {/* 4-Week Volume Bars */}
      <section className="club-panel p-4 space-y-3">
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">
          Weekly Output
        </p>

        <div className="grid grid-cols-4 gap-3 items-end h-28 pt-1">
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
                <span className="font-mono text-xs font-bold text-foreground">
                  {wk.completed}
                </span>
                <div className="w-full bg-surface-muted rounded-md h-14 flex items-end overflow-hidden">
                  <div
                    className="w-full bg-grid-blue rounded-md transition-all duration-300"
                    style={{ height: `${heightPct}%` }}
                  />
                </div>
                <span className="text-[10px] text-muted font-medium">
                  {wk.label}
                </span>
              </div>
            );
          })}
        </div>
      </section>

      {/* Clean Hairline Activity Breakdown List */}
      <section className="space-y-2">
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted px-1">
          By Activity
        </p>
        {activityBreakdown.length === 0 ? (
          <p className="text-xs text-muted px-1">No activities logged yet.</p>
        ) : (
          <div className="club-panel divide-y divide-border overflow-hidden">
            {activityBreakdown.map((item) => {
              const pct30 = Math.round(item.consistency30d * 100);
              const detailText =
                item.trackingMethod === "duration" && item.totalMinutes > 0
                  ? `${formatDurationTotal(item.totalMinutes)} total · avg ${item.avgMinutes}m`
                  : (item.trackingMethod === "quantity" ||
                        item.trackingMethod === "counter") &&
                      item.totalAmount > 0
                    ? `${item.totalAmount.toLocaleString()} ${item.targetUnit ?? ""} total`
                    : `${item.totalCompletedDays} logged`;

              return (
                <div key={item.id} className="p-4 space-y-2">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="text-grid-blue shrink-0">
                        <ActivityIcon type={item.activityType} />
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold truncate">
                          {item.title}
                        </p>
                        <p className="text-[11px] text-muted font-mono">
                          {item.currentStreak}d streak · {detailText}
                        </p>
                      </div>
                    </div>
                    <span className="font-mono text-sm font-bold text-foreground shrink-0">
                      {pct30}%
                    </span>
                  </div>
                  <div className="h-1 w-full rounded-full bg-surface-muted overflow-hidden">
                    <div
                      className="h-full bg-grid-blue rounded-full transition-all"
                      style={{ width: `${pct30}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

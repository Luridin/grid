"use client";

import { GridLogo } from "@/components/GridLogo";

function BrandHeaderSkeleton({
  sublabel,
  rightPill = false,
  rightCircle = false,
}: {
  sublabel?: string;
  rightPill?: boolean;
  rightCircle?: boolean;
}) {
  return (
    <header className="sticky top-0 z-30 bg-background/85 backdrop-blur-xl border-b border-border/70 px-5 pt-safe pb-3 flex items-center justify-between gap-2">
      <div className="flex items-center gap-1.5">
        <GridLogo className="w-[18px] h-6 text-foreground" />
        <span className="text-xl font-bold tracking-[-0.04em]">GRID</span>
        {sublabel && (
          <span className="text-xs font-medium text-muted">/ {sublabel}</span>
        )}
      </div>
      {rightPill && (
        <div className="h-7 w-22 rounded-full bg-surface-muted border border-border animate-pulse" />
      )}
      {rightCircle && (
        <div className="h-9 w-9 rounded-full bg-surface-muted border border-border animate-pulse" />
      )}
    </header>
  );
}

export function FeedSkeleton() {
  return (
    <div
      aria-busy="true"
      aria-label="Loading feed"
      className="flex flex-col min-h-[calc(100dvh-5.5rem)]"
    >
      <BrandHeaderSkeleton rightCircle />
      <div className="flex-1 flex flex-col justify-center px-4 pt-4 pb-20">
        <div className="bg-surface border border-border rounded-3xl overflow-hidden flex flex-col min-h-[420px] shadow-[0_14px_34px_rgba(11,13,17,0.08)]">
          <div className="p-5 flex flex-col justify-between min-h-[240px] bg-surface bg-dot-grid-light border-b border-border animate-pulse">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-full bg-surface-muted" />
              <div className="space-y-1.5">
                <div className="h-3.5 w-28 rounded-md bg-surface-muted" />
                <div className="h-2.5 w-12 rounded-md bg-surface-muted" />
              </div>
            </div>
            <div className="py-6 space-y-2.5">
              <div className="h-5 w-5/6 rounded-lg bg-surface-muted" />
              <div className="h-5 w-3/5 rounded-lg bg-surface-muted" />
            </div>
            <div className="flex items-center gap-1.5">
              {[0, 1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="h-7 w-12 rounded-full bg-surface-muted"
                />
              ))}
            </div>
          </div>
          <div className="flex-1 px-4 py-3.5 space-y-2.5 animate-pulse">
            <div className="h-3 w-44 rounded-md bg-surface-muted" />
            <div className="h-3 w-32 rounded-md bg-surface-muted/70" />
          </div>
          <div className="border-t border-border bg-surface-muted/40 px-4 py-2.5 flex items-center justify-between gap-2 animate-pulse">
            <div className="h-4 w-28 rounded-md bg-surface-muted" />
            <div className="w-8 h-8 rounded-full bg-surface-muted" />
          </div>
        </div>
      </div>
    </div>
  );
}

export function TodaySkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading checklist" className="flex flex-col">
      <BrandHeaderSkeleton rightPill />
      <div className="px-4 pt-4 pb-24 space-y-5">
        <section className="rounded-3xl bg-obsidian bg-dot-grid-dark border border-white/10 p-5 space-y-5 shadow-[0_14px_34px_rgba(11,13,17,0.22)]">
          <div className="flex items-center justify-between animate-pulse">
            <div className="h-3 w-24 rounded-md bg-white/12" />
            <div className="h-5 w-16 rounded-full bg-white/12" />
          </div>
          <div className="flex items-end justify-between gap-4 animate-pulse">
            <div className="space-y-2.5">
              <div className="h-12 w-28 rounded-xl bg-white/12" />
              <div className="h-3 w-36 rounded-md bg-white/10" />
            </div>
            <div className="w-16 h-16 rounded-2xl bg-white/10 border border-white/15" />
          </div>
          <div className="h-2 w-full rounded-full bg-white/12 animate-pulse" />
          <div className="grid grid-cols-7 gap-1.5 pt-1 animate-pulse">
            {Array.from({ length: 7 }).map((_, i) => (
              <div key={i} className="h-11 rounded-xl bg-white/8" />
            ))}
          </div>
        </section>

        <div className="space-y-2">
          <div className="flex items-center justify-between px-1 animate-pulse">
            <div className="h-3 w-12 rounded bg-surface-muted" />
            <div className="h-3 w-24 rounded bg-surface-muted" />
          </div>
          <div className="club-panel divide-y divide-border overflow-hidden">
            {Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="flex items-center gap-3.5 px-4 py-3.5 animate-pulse"
              >
                <div className="w-10 h-10 rounded-full bg-surface-muted shrink-0" />
                <div className="flex-1 space-y-1.5">
                  <div className="h-3.5 w-32 rounded-md bg-surface-muted" />
                  <div className="h-2.5 w-20 rounded-md bg-surface-muted/80" />
                </div>
                <div className="h-7 w-14 rounded-xl bg-surface-muted shrink-0" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function AnalyticsSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading analytics" className="space-y-5">
      <section className="rounded-3xl bg-obsidian bg-dot-grid-dark p-5 border border-white/10 space-y-5">
        <div className="flex items-start justify-between animate-pulse">
          <div className="space-y-2">
            <div className="h-3 w-28 rounded bg-white/12" />
            <div className="h-11 w-24 rounded-xl bg-white/12" />
          </div>
          <div className="space-y-2 text-right">
            <div className="h-3 w-14 rounded bg-white/12 ml-auto" />
            <div className="h-6 w-16 rounded-lg bg-white/12 ml-auto" />
          </div>
        </div>
        <div className="grid grid-cols-3 gap-3 pt-4 border-t border-white/10 animate-pulse">
          {[0, 1, 2].map((i) => (
            <div key={i} className="space-y-1.5">
              <div className="h-2.5 w-16 rounded bg-white/10" />
              <div className="h-5 w-12 rounded bg-white/14" />
            </div>
          ))}
        </div>
      </section>

      <section className="club-panel p-4 space-y-3.5 animate-pulse">
        <div className="flex items-center justify-between">
          <div className="h-3 w-20 rounded bg-surface-muted" />
          <div className="h-3 w-28 rounded bg-surface-muted" />
        </div>
        <div className="grid grid-cols-7 gap-1.5">
          {Array.from({ length: 28 }).map((_, i) => (
            <div key={i} className="aspect-square rounded-lg bg-surface-muted" />
          ))}
        </div>
      </section>

      <section className="club-panel p-4 space-y-3 animate-pulse">
        <div className="h-3 w-24 rounded bg-surface-muted" />
        <div className="grid grid-cols-4 gap-3 items-end h-24 pt-1">
          {[55, 80, 65, 90].map((pct, i) => (
            <div
              key={i}
              className="w-full rounded-md bg-surface-muted"
              style={{ height: `${pct}%` }}
            />
          ))}
        </div>
      </section>
    </div>
  );
}

export function ProfileSkeleton({ isMemberView = false }: { isMemberView?: boolean }) {
  return (
    <div aria-busy="true" aria-label="Loading profile" className="flex flex-col">
      <BrandHeaderSkeleton
        sublabel={isMemberView ? "Member" : undefined}
        rightPill={!isMemberView}
      />

      <section className="px-5 pt-5 pb-4 space-y-3.5 animate-pulse">
        <div className="flex items-center gap-5">
          <div className="w-20 h-20 rounded-full bg-surface-muted shrink-0" />
          <div className="flex-1 grid grid-cols-3 gap-2">
            {[0, 1, 2].map((i) => (
              <div key={i} className="flex flex-col items-center gap-1.5 py-1">
                <div className="h-5 w-8 rounded bg-surface-muted" />
                <div className="h-2.5 w-10 rounded bg-surface-muted" />
              </div>
            ))}
          </div>
        </div>
        <div className="space-y-1.5">
          <div className="h-4 w-36 rounded-md bg-surface-muted" />
          <div className="h-3 w-20 rounded-md bg-surface-muted" />
        </div>
        <div className="h-14 w-full rounded-2xl bg-surface-muted/70 border border-border/60" />
      </section>

      <div className="border-y border-border bg-surface/60 grid grid-cols-2 py-3 px-6 gap-6 animate-pulse">
        <div className="h-4 w-20 mx-auto rounded bg-surface-muted" />
        <div className="h-4 w-20 mx-auto rounded bg-surface-muted" />
      </div>

      <div className="px-4 py-4 space-y-3.5 animate-pulse">
        {[0, 1].map((i) => (
          <div key={i} className="club-panel p-4 space-y-2.5">
            <div className="h-3 w-24 rounded bg-surface-muted" />
            <div className="h-4 w-5/6 rounded bg-surface-muted" />
            <div className="h-4 w-2/3 rounded bg-surface-muted" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function CircleSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading circle" className="flex flex-col">
      <BrandHeaderSkeleton sublabel="Circle" />
      <div className="px-4 py-4 space-y-5">
        <section className="rounded-3xl bg-obsidian bg-dot-grid-dark border border-white/10 p-5 space-y-4 animate-pulse">
          <div className="space-y-2">
            <div className="h-3 w-20 rounded bg-white/12" />
            <div className="h-9 w-24 rounded-lg bg-white/14" />
          </div>
          <div className="h-10 w-full rounded-xl bg-white/12" />
        </section>

        <div className="space-y-2 animate-pulse">
          <div className="h-3 w-24 rounded bg-surface-muted mx-1" />
          <div className="club-panel divide-y divide-border overflow-hidden">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="px-4 py-3.5 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-surface-muted" />
                  <div className="space-y-1.5">
                    <div className="h-3.5 w-28 rounded bg-surface-muted" />
                    <div className="h-2.5 w-16 rounded bg-surface-muted" />
                  </div>
                </div>
                <div className="h-6 w-20 rounded-full bg-surface-muted" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function NotificationsSkeleton() {
  return (
    <div
      aria-busy="true"
      aria-label="Loading notifications"
      className="flex flex-col flex-1"
    >
      <BrandHeaderSkeleton sublabel="Notifications" />
      <div className="px-4 py-4 animate-pulse">
        <div className="club-panel divide-y divide-border overflow-hidden">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="px-4 py-3.5 flex items-start gap-3">
              <div className="w-9 h-9 rounded-full bg-surface-muted shrink-0" />
              <div className="flex-1 space-y-1.5 pt-0.5">
                <div className="h-3.5 w-4/5 rounded bg-surface-muted" />
                <div className="h-3 w-1/2 rounded bg-surface-muted/70" />
              </div>
              <div className="h-3 w-7 rounded bg-surface-muted shrink-0 mt-1" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

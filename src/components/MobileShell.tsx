"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Suspense, useEffect, useSyncExternalStore } from "react";
import { motion } from "framer-motion";
import {
  applyTheme,
  getStoredTheme,
  isForcedDarkPathname,
} from "@/lib/theme";
import { hydrateClientCache } from "@/lib/client-cache";
import { prewarmAllTabCaches } from "@/lib/prefetch";
import {
  getServerTourSnapshot,
  getTourSnapshot,
  GUIDED_TOUR_STEPS,
  subscribeTour,
} from "@/lib/guided-tour";
import {
  LiveStreakProvider,
  useLiveStreaks,
} from "@/components/LiveStreakProvider";
import { GuidedTour } from "@/components/GuidedTour";
import { AvatarLightbox } from "@/components/MemberAvatar";
import {
  AccountNavIcon,
  HomeNavIcon,
  TodayNavIcon,
} from "@/components/NavIcons";

const NAV_ITEMS = [
  { href: "/", label: "Home", Icon: HomeNavIcon },
  { href: "/today", label: "Activity", Icon: TodayNavIcon },
  { href: "/account", label: "Profile", Icon: AccountNavIcon },
] as const;

const HIDE_NAV_PREFIXES = ["/invite", "/login", "/privacy"];

const DOCK_SPRING = {
  type: "spring" as const,
  stiffness: 400,
  damping: 25,
};

function MobileShellContent({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { hydrateStreaks } = useLiveStreaks();
  const tour = useSyncExternalStore(
    subscribeTour,
    getTourSnapshot,
    getServerTourSnapshot
  );
  const tourStep = tour.active
    ? GUIDED_TOUR_STEPS[tour.stepIndex] ?? null
    : null;
  const tourDockHref = tourStep?.dockHref ?? null;
  const hideNav = HIDE_NAV_PREFIXES.some((prefix) =>
    pathname.startsWith(prefix)
  );
  const forceDarkRoute = isForcedDarkPathname(pathname);

  useEffect(() => {
    applyTheme(getStoredTheme(), { forceDark: forceDarkRoute });
  }, [pathname, forceDarkRoute]);

  useEffect(() => {
    if (hideNav) return;

    // 1. Hydrate any persisted localStorage snapshots into RAM immediately after mount
    hydrateClientCache();

    // 2. Prefetch all 5 route bundles so tab JS is already downloaded
    for (const item of NAV_ITEMS) {
      if (item.href !== pathname) {
        router.prefetch(item.href);
      }
    }

    // 3. After the opening tab's request gets first priority, silently pre-warm the other 4 tab APIs
    const timer = window.setTimeout(() => {
      void prewarmAllTabCaches(pathname, hydrateStreaks);
    }, 350);

    return () => window.clearTimeout(timer);
  }, [hideNav, pathname, router, hydrateStreaks]);

  return (
    <>
      <main className={hideNav ? "flex-1 flex flex-col" : "flex-1 pb-24"}>
        {children}
      </main>

      {!hideNav && (
        <>
          <GuidedTour />
          <nav
            aria-label="Primary navigation"
            className={`fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-[430px] bg-surface/90 backdrop-blur-xl border-t border-border pb-safe pt-2 px-3 transition-all ${
              tourDockHref ? "z-[60]" : "z-40"
            }`}
          >
            <ul className="grid grid-cols-3">
              {NAV_ITEMS.map(({ href, label, Icon }) => {
                const active =
                  href === "/" ? pathname === "/" : pathname.startsWith(href);
                const isSpotlight = tourDockHref === href;
                const isDimmedByTour = Boolean(tourDockHref && !isSpotlight);

                return (
                  <li key={href} className="relative">
                    <Link
                      href={href}
                      tabIndex={tour.active ? -1 : undefined}
                      onClick={(e) => {
                        if (tour.active) e.preventDefault();
                      }}
                      className={`relative flex flex-col items-center justify-center gap-1 py-1.5 rounded-2xl transition-all ${
                        active || isSpotlight
                          ? "text-grid-blue"
                          : "text-muted hover:text-foreground"
                      } ${
                        isSpotlight
                          ? "bg-grid-blue-soft/80 ring-2 ring-grid-blue shadow-[0_0_18px_rgba(37,99,235,0.35)]"
                          : ""
                      } ${isDimmedByTour ? "opacity-35" : ""}`}
                    >
                      <motion.span
                        animate={{
                          scale: isSpotlight ? 1.16 : active ? 1.1 : 1,
                          y: isSpotlight || active ? -1 : 0,
                        }}
                        whileTap={{ scale: 0.9 }}
                        transition={DOCK_SPRING}
                      >
                        <Icon active={active || isSpotlight} />
                      </motion.span>
                      <span
                        className={`text-[10px] tracking-tight ${
                          active || isSpotlight
                            ? "font-semibold"
                            : "font-medium"
                        }`}
                      >
                        {label}
                      </span>
                      {(active || isSpotlight) && (
                        <motion.span
                          layoutId="dock-indicator"
                          transition={DOCK_SPRING}
                          className="w-4 h-[3px] rounded-full bg-grid-blue mt-0.5"
                        />
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
        </>
      )}
    </>
  );
}

export function MobileShell({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    const sync = () => applyTheme(getStoredTheme());
    sync();
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    mq.addEventListener("change", sync);
    if ("serviceWorker" in navigator) {
      void navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
    return () => mq.removeEventListener("change", sync);
  }, []);

  return (
    <LiveStreakProvider>
      <div className="w-full max-w-[430px] min-h-dvh bg-background flex flex-col relative shadow-[0_0_50px_rgba(11,13,17,0.12)] dark:shadow-[0_0_60px_rgba(0,0,0,0.65)] sm:border-x sm:border-border">
        <Suspense
          fallback={<main className="flex-1 flex flex-col">{children}</main>}
        >
          <MobileShellContent>{children}</MobileShellContent>
          <AvatarLightbox />
        </Suspense>
      </div>
    </LiveStreakProvider>
  );
}

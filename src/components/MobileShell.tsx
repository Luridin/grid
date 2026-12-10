"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Suspense, useEffect } from "react";
import { motion } from "framer-motion";
import { applyTheme, getStoredTheme } from "@/lib/theme";
import { hydrateClientCache } from "@/lib/client-cache";
import { prewarmAllTabCaches } from "@/lib/prefetch";
import {
  LiveStreakProvider,
  useLiveStreaks,
} from "@/components/LiveStreakProvider";
import {
  AccountNavIcon,
  CircleNavIcon,
  FeedNavIcon,
  TimelineNavIcon,
  TodayNavIcon,
} from "@/components/NavIcons";

const NAV_ITEMS = [
  { href: "/", label: "Feed", Icon: FeedNavIcon },
  { href: "/circle", label: "Circle", Icon: CircleNavIcon },
  { href: "/today", label: "Today", Icon: TodayNavIcon },
  { href: "/timeline", label: "Timeline", Icon: TimelineNavIcon },
  { href: "/account", label: "Account", Icon: AccountNavIcon },
] as const;

const HIDE_NAV_PREFIXES = ["/invite", "/login"];

const DOCK_SPRING = {
  type: "spring" as const,
  stiffness: 400,
  damping: 25,
};

function MobileShellContent({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { hydrateStreaks } = useLiveStreaks();
  const hideNav = HIDE_NAV_PREFIXES.some((prefix) =>
    pathname.startsWith(prefix)
  );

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
        <nav
          aria-label="Primary navigation"
          className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-[430px] bg-surface/85 backdrop-blur-xl border-t border-border pb-safe pt-2 px-3 z-40"
        >
          <ul className="grid grid-cols-5">
            {NAV_ITEMS.map(({ href, label, Icon }) => {
              const active =
                href === "/" ? pathname === "/" : pathname.startsWith(href);

              return (
                <li key={href} className="relative">
                  <Link
                    href={href}
                    className={`relative flex flex-col items-center justify-center gap-1 py-1.5 transition-colors ${
                      active
                        ? "text-grid-blue"
                        : "text-muted hover:text-foreground"
                    }`}
                  >
                    <motion.span
                      animate={{ scale: active ? 1.1 : 1, y: active ? -1 : 0 }}
                      whileTap={{ scale: 0.9 }}
                      transition={DOCK_SPRING}
                    >
                      <Icon active={active} />
                    </motion.span>
                    <span
                      className={`text-[10px] tracking-tight ${
                        active ? "font-semibold" : "font-medium"
                      }`}
                    >
                      {label}
                    </span>
                    {active && (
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
      <div className="w-full max-w-[430px] min-h-dvh bg-background flex flex-col relative shadow-[0_0_50px_rgba(11,13,17,0.12)] sm:border-x sm:border-border">
        <Suspense
          fallback={<main className="flex-1 flex flex-col">{children}</main>}
        >
          <MobileShellContent>{children}</MobileShellContent>
        </Suspense>
      </div>
    </LiveStreakProvider>
  );
}

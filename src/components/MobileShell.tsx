"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useEffect } from "react";
import { motion } from "framer-motion";
import { CalendarCheck2, Clock, Grid2x2, UserRound, Users } from "lucide-react";
import { applyTheme, getStoredTheme } from "@/lib/theme";
import { LiveStreakProvider } from "@/components/LiveStreakProvider";

const NAV_ITEMS = [
  { href: "/", label: "Feed", icon: Grid2x2 },
  { href: "/circle", label: "Circle", icon: Users },
  { href: "/today", label: "Today", icon: CalendarCheck2 },
  { href: "/timeline", label: "Timeline", icon: Clock },
  { href: "/account", label: "Account", icon: UserRound },
] as const;

const HIDE_NAV_PREFIXES = ["/invite", "/login"];

const NAV_SPRING = {
  type: "spring" as const,
  stiffness: 400,
  damping: 25,
};

function MobileShellContent({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const hideNav = HIDE_NAV_PREFIXES.some((prefix) =>
    pathname.startsWith(prefix)
  );

  return (
    <>
      <main className={hideNav ? "flex-1 flex flex-col" : "flex-1 pb-24"}>
        {children}
      </main>

      {!hideNav && (
        <nav
          aria-label="Primary navigation"
          className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-[430px] bg-surface/95 backdrop-blur-md border-t-2 border-border pb-safe pt-2 px-2 z-40"
        >
          <ul className="grid grid-cols-5 gap-1">
            {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
              const active =
                href === "/" ? pathname === "/" : pathname.startsWith(href);

              return (
                <li key={href} className="relative">
                  <Link
                    href={href}
                    className={`relative flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl transition-colors ${
                      active
                        ? "text-grid-blue font-bold"
                        : "text-muted hover:text-foreground"
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="bottom-nav-active-pill"
                        transition={NAV_SPRING}
                        className="absolute inset-0 rounded-xl bg-grid-blue-soft/85 border-2 border-grid-blue/35 -z-10"
                      />
                    )}
                    <motion.span
                      animate={{ scale: active ? 1.08 : 1 }}
                      transition={NAV_SPRING}
                    >
                      <Icon
                        className="w-5 h-5"
                        strokeWidth={active ? 2.4 : 1.85}
                      />
                    </motion.span>
                    <span className="text-[10px] tracking-tight">{label}</span>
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
    return () => mq.removeEventListener("change", sync);
  }, []);

  return (
    <LiveStreakProvider>
      <div className="w-full max-w-[430px] min-h-dvh bg-background flex flex-col relative shadow-[0_0_40px_rgba(15,17,21,0.08)] sm:border-x sm:border-border">
        <Suspense
          fallback={<main className="flex-1 flex flex-col">{children}</main>}
        >
          <MobileShellContent>{children}</MobileShellContent>
        </Suspense>
      </div>
    </LiveStreakProvider>
  );
}

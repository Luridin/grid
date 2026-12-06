"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";
import { CalendarCheck2, Clock, Grid2x2, UserRound, Users } from "lucide-react";

const NAV_ITEMS = [
  { href: "/", label: "Feed", icon: Grid2x2 },
  { href: "/today", label: "Today", icon: CalendarCheck2 },
  { href: "/circle", label: "Circle", icon: Users },
  { href: "/timeline", label: "Timeline", icon: Clock },
  { href: "/account", label: "Account", icon: UserRound },
] as const;

const HIDE_NAV_PREFIXES = ["/invite", "/login"];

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
          className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-[430px] bg-surface/95 backdrop-blur-md border-t border-border pb-safe pt-2 px-2 z-40"
        >
          <ul className="grid grid-cols-5 gap-0.5">
            {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
              const active =
                href === "/" ? pathname === "/" : pathname.startsWith(href);

              return (
                <li key={href}>
                  <Link
                    href={href}
                    className={`flex flex-col items-center justify-center gap-1 py-1.5 rounded-xl transition-colors ${
                      active
                        ? "text-foreground font-semibold"
                        : "text-muted hover:text-foreground"
                    }`}
                  >
                    <Icon
                      className="w-5 h-5"
                      strokeWidth={active ? 2.25 : 1.75}
                    />
                    <span className="text-[11px] tracking-tight">{label}</span>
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
  return (
    <div className="w-full max-w-[430px] min-h-dvh bg-background flex flex-col relative shadow-[0_0_40px_rgba(20,20,19,0.08)] sm:border-x sm:border-border">
      <Suspense fallback={<main className="flex-1 flex flex-col">{children}</main>}>
        <MobileShellContent>{children}</MobileShellContent>
      </Suspense>
    </div>
  );
}

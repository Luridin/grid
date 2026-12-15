export type ThemePreference = "light" | "dark" | "system";

export const THEME_STORAGE_KEY = "grid-theme";
export const LIGHT_THEME_COLOR = "#f5f7fa";
export const DARK_THEME_COLOR = "#090b0f";

export function isForcedDarkPathname(pathname?: string | null): boolean {
  if (!pathname) return false;
  return pathname.startsWith("/login") || pathname.startsWith("/invite");
}

export function getStoredTheme(): ThemePreference {
  if (typeof window === "undefined") return "dark";
  const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
  if (raw === "light" || raw === "dark" || raw === "system") return raw;
  return "dark";
}

export function applyTheme(
  pref: ThemePreference,
  options?: { forceDark?: boolean }
) {
  if (typeof window === "undefined") return;
  const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  const forceDark =
    options?.forceDark || isForcedDarkPathname(window.location.pathname);
  const isDark =
    forceDark || pref === "dark" || (pref === "system" && prefersDark);

  document.documentElement.classList.toggle("dark", isDark);

  const color = isDark ? DARK_THEME_COLOR : LIGHT_THEME_COLOR;
  const metas = document.querySelectorAll('meta[name="theme-color"]');
  if (metas.length > 0) {
    metas.forEach((meta) => meta.setAttribute("content", color));
  } else {
    const meta = document.createElement("meta");
    meta.name = "theme-color";
    meta.content = color;
    document.head.appendChild(meta);
  }
}

export function setThemePreference(pref: ThemePreference) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(THEME_STORAGE_KEY, pref);
  applyTheme(pref);
}

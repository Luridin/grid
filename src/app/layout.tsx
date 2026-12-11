import type { Metadata, Viewport } from "next";
import "./globals.css";
import { MobileShell } from "@/components/MobileShell";

export const metadata: Metadata = {
  title: "Grid",
  description:
    "Invite-only close-friend feed and private habit commitments. No ads, no reels, no distractions.",
  applicationName: "Grid",
  manifest: "/manifest-v2.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Grid",
  },
  formatDetection: {
    telephone: false,
  },
  icons: {
    icon: [
      { url: "/icons/grid-192.png", sizes: "192x192", type: "image/png" },
      { url: "/favicon.ico", sizes: "48x48" },
      { url: "/logo.svg", type: "image/svg+xml" },
    ],
    apple: "/icons/grid-192.png",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  themeColor: "#0b0d11",
};

const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem('grid-theme');var d=t==='dark'||(t==='system'&&window.matchMedia('(prefers-color-scheme: dark)').matches);if(d){document.documentElement.classList.add('dark');var m=document.querySelector('meta[name="theme-color"]');if(m)m.setAttribute('content','#090b0f');}}catch(e){}})();`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-dvh bg-backdrop text-foreground flex justify-center">
        <MobileShell>{children}</MobileShell>
      </body>
    </html>
  );
}

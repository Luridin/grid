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
    statusBarStyle: "black-translucent",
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
  viewportFit: "cover",
  themeColor: "#090b0f",
};

const THEME_INIT_SCRIPT = `(function(){try{var p=location.pathname||'';var authDark=p.indexOf('/login')===0||p.indexOf('/invite')===0;var t=localStorage.getItem('grid-theme');var d=authDark||!t||t==='dark'||(t==='system'&&window.matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.classList.toggle('dark',d);var c=d?'#090b0f':'#f5f7fa';var ms=document.querySelectorAll('meta[name="theme-color"]');for(var i=0;i<ms.length;i++){ms[i].setAttribute('content',c);}}catch(e){}})();`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="dark h-full antialiased" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-dvh bg-backdrop text-foreground flex justify-center">
        <MobileShell>{children}</MobileShell>
      </body>
    </html>
  );
}

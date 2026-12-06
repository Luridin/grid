import type { Metadata, Viewport } from "next";
import "./globals.css";
import { MobileShell } from "@/components/MobileShell";

export const metadata: Metadata = {
  title: "Grid",
  description:
    "Invite-only close-friend feed and private habit commitments. No ads, no reels, no distractions.",
  applicationName: "Grid",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Grid",
  },
  formatDetection: {
    telephone: false,
  },
  icons: {
    icon: "/icons/icon-192.png",
    apple: "/icons/icon-192.png",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  themeColor: "#FAF9F6",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-dvh bg-[#EFECE6] text-foreground flex justify-center">
        <MobileShell>{children}</MobileShell>
      </body>
    </html>
  );
}

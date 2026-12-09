import type { Metadata, Viewport } from "next";
import "@fontsource-variable/inter";
import "@fontsource-variable/fraunces";
import "./globals.css";
import { getContext } from "@/lib/session";
import { appearance, parseHouseholdSettings } from "@/lib/settings";
import { ServiceWorkerRegister } from "@/components/shell/sw-register";
import { startupImages } from "@/lib/pwa/splash";

export const metadata: Metadata = {
  title: { default: "Family Hub", template: "%s · Family Hub" },
  description: "Your household, organized.",
  manifest: "/manifest.webmanifest",
  icons: { icon: [{ url: "/icon.svg", type: "image/svg+xml" }, { url: "/pwa/icon-192.png", sizes: "192x192", type: "image/png" }], apple: "/pwa/apple-touch-icon.png" },
  // iPhone/iPad "Add to Home Screen": standalone, full-screen app with its own icon and splash screens.
  appleWebApp: { capable: true, title: "Family Hub", statusBarStyle: "black-translucent", startupImage: startupImages },
  formatDetection: { telephone: false },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#f7f3ea",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const ctx = await getContext().catch(() => null);
  const look = ctx ? appearance(parseHouseholdSettings(ctx.household.settings), new Date(), ctx.household.timezone) : { mode: "light" as const, style: {} };
  return (
    <html lang="en" data-mode={look.mode === "auto" ? undefined : look.mode} data-auto-mode={look.mode === "auto" ? "1" : undefined} style={look.style as React.CSSProperties} suppressHydrationWarning>
      <body className="min-h-dvh">{children}<ServiceWorkerRegister /></body>
    </html>
  );
}

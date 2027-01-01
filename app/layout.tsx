import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { JetBrains_Mono } from "next/font/google";
import { preload } from "react-dom";
import { env } from "@/lib/env";
import { SITE_TITLE, TITLE_TEMPLATE } from "@/lib/pageTitle";
import { THEME_SCRIPT } from "@/lib/theme";
import PressFeedback from "@/components/pwa/PressFeedback";
import ServiceWorkerRegister from "@/components/pwa/ServiceWorkerRegister";
import { APPLE_STARTUP_IMAGES } from "./_splash";
import iconFont from "../styles/fonts/icons.woff2";

// Design-system foundations (ported verbatim from the AERIE design bundle).
import "../styles/fonts.css";
import "../styles/colors_and_type.css";
import "../styles/components.css";
import "../styles/motion.css";
import "../styles/press.css";
import "../styles/overlays.css";
// App-shell base + --font-mono override (must load after colors_and_type.css).
import "./globals.css";

// Self-host JetBrains Mono; globals.css wires it into --font-mono.
const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains",
  subsets: ["latin"],
  weight: ["400", "500", "700"],
  display: "swap",
});

// Critical for mobile: without this, browsers render at ~980px and every
// breakpoint is dead. mobile-web-app-capable gives the portal a native feel.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // Draw under the notch and home indicator, so env(safe-area-inset-*) reports them.
  viewportFit: "cover",
};

export const metadata: Metadata = {
  // Required so the auto-discovered icon / opengraph-image / twitter-image
  // routes resolve to absolute URLs.
  metadataBase: new URL(env.portalUrl),
  // Each page names itself; shared links keep the long name.
  title: { default: SITE_TITLE, template: TITLE_TEMPLATE },
  openGraph: { title: "AERIE — Media Command Center" },
  description: "AERIE — Media Command Center. Private media portal — every service, one vantage point.",
  // iOS add-to-home-screen: standalone display + black status bar, plus a branded launch
  // screen per device size (app/_splash.ts, rendered by app/pwa/splash/[size]).
  appleWebApp: {
    capable: true,
    title: "AERIE",
    statusBarStyle: "black-translucent",
    startupImage: APPLE_STARTUP_IMAGES,
  },
};

// THEME_SCRIPT runs synchronously before first paint: it applies the saved theme's `dark`
// class to <html> and adds the browser-bar colour, so nothing flashes before React is there.
// suppressHydrationWarning is needed because the server always emits `dark`.

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Per-request CSP nonce set by proxy.ts. Reading it opts the root layout
  // into dynamic rendering — safe, since every real page is already dynamic and the static metadata
  // routes (icon/manifest/opengraph) bypass this layout.
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  // The icons are on every page: ask for their font before the stylesheet names it.
  preload(iconFont, { as: "font", type: "font/woff2", crossOrigin: "anonymous" });
  return (
    <html lang="en" className={`dark ${jetbrainsMono.variable}`} suppressHydrationWarning>
      <head>
        {/* Blocking theme script — must run before any paint. Nonce'd so it satisfies script-src. */}
        <script nonce={nonce} dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>
        <ServiceWorkerRegister />
        <PressFeedback />
        {children}
      </body>
    </html>
  );
}

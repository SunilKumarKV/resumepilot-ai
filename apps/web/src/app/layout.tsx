import { GeistSans } from "geist/font/sans";
import "geist/css/mono.css";
import { InitialLoadSplash, splashInit } from "../components/initial-load-splash";
import { MotionProvider } from "../components/motion-provider";
import { motionInit } from "../lib/motion";
import { themeColors, themeInit } from "../lib/theme";
import { headers } from "next/headers";
import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import { FeedbackProvider } from "../components/feedback-provider";
import { publicSite, siteDescription, siteName } from "../../site-config";

const { origin } = publicSite();

export const metadata: Metadata = {
  metadataBase: origin ? new URL(origin) : undefined,
  title: { default: siteName, template: `%s | ${siteName}` },
  description: siteDescription,
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  viewportFit: "cover",
  colorScheme: "light dark",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: themeColors.light },
    { media: "(prefers-color-scheme: dark)", color: themeColors.dark },
  ],
};

export default async function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  const nonce = (await headers()).get("x-resumepilot-nonce") ?? undefined;
  return (
    <html lang="en" className={GeistSans.variable} suppressHydrationWarning>
      <head><script nonce={nonce} dangerouslySetInnerHTML={{ __html: themeInit + motionInit + splashInit }} /></head>
      <body className="bg-canvas font-sans text-ink antialiased"><InitialLoadSplash /><FeedbackProvider />{children}<MotionProvider /></body>
    </html>
  );
}

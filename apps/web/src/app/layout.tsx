import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import { publicSite, siteDescription, siteName } from "../../site-config";

const { origin } = publicSite();

export const metadata: Metadata = {
  metadataBase: origin ? new URL(origin) : undefined,
  title: { default: siteName, template: `%s | ${siteName}` },
  description: siteDescription,
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en">
      <body className="bg-[#f4f6f0] font-sans text-[#173329] antialiased">{children}</body>
    </html>
  );
}

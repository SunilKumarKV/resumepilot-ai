import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "ResumePilot AI",
  description: "AI resume analysis and explainable job matching for students and freshers.",
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en">
      <body className="bg-stone-50 font-sans text-slate-950 antialiased">{children}</body>
    </html>
  );
}

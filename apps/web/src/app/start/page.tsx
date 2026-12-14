import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

export const metadata: Metadata = { title: "Start" };

export default async function StartPage() {
  const jar = await cookies();
  redirect(jar.has("__Host-resumepilot_session") || jar.has("resumepilot_session") ? "/resumes" : "/register?next=resumes");
}

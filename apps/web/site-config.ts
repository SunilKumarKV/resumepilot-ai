export const siteName = "ResumePilot AI";
export const siteDescription = "Analyze your resume, compare it with a job description, and see what to improve before you apply.";

export function showSampleContent(env = process.env) {
  return env.SHOW_SAMPLE_CONTENT === "true" || (env.SHOW_SAMPLE_CONTENT === undefined && env.NODE_ENV !== "production");
}

export function publicPages() {
  return showSampleContent() ? ["/", "/sample-comparison"] : ["/"];
}

export const privateRoutes = [
  "/preparation",
  "/admin",
  "/shared-resume", "/data-privacy",
  "/cover-letters", "/resume-editor", "/notifications",
  "/forgot-password", "/reset-password", "/verify-email", "/settings",
  "/api", "/applications", "/career", "/compare", "/dashboard", "/interview-practice", "/jobs", "/login",
  "/placement", "/profile", "/recommendations", "/register", "/resumes", "/start",
];

export function publicSite() {
  const configured = process.env.PUBLIC_SITE_URL;
  let origin: string | undefined;
  if (configured) {
    const url = new URL(configured);
    if (url.protocol !== "https:" || url.href !== `${url.origin}/`) {
      throw new Error("PUBLIC_SITE_URL must be an HTTPS origin.");
    }
    origin = url.origin;
  }
  const indexable = Boolean(origin && process.env.WEB_INDEXABLE === "true" &&
    (!process.env.VERCEL_ENV || process.env.VERCEL_ENV === "production"));
  return { origin, indexable };
}

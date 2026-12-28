import { NextResponse, type NextRequest } from "next/server";

import { showSampleContent } from "../site-config";

export function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  if (["/sample-resume.pdf", "/comparison-preview-light.webp", "/comparison-preview-dark.webp"].includes(path) && !showSampleContent()) {
    return new NextResponse(null, { status: 404 });
  }
  const headers = new Headers(request.headers);
  headers.set("x-resumepilot-return-path", request.nextUrl.pathname + request.nextUrl.search);
  return NextResponse.next({ request: { headers } });
}

export const config = {
  matcher: [
    "/sample-resume.pdf", "/comparison-preview-light.webp", "/comparison-preview-dark.webp",
    "/preparation/:path*",
    "/cover-letters/:path*", "/resume-editor/:path*", "/notifications/:path*",
    "/admin/:path*", "/settings/:path*", "/dashboard/:path*", "/resumes/:path*", "/jobs/:path*", "/compare/:path*",
    "/applications/:path*", "/placement/:path*", "/profile/:path*",
    "/recommendations/:path*", "/interview-practice/:path*",
  ],
};

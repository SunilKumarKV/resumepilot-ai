import { NextResponse, type NextRequest } from "next/server";

export function proxy(request: NextRequest) {
  const headers = new Headers(request.headers);
  headers.set("x-resumepilot-return-path", request.nextUrl.pathname + request.nextUrl.search);
  return NextResponse.next({ request: { headers } });
}

export const config = {
  matcher: [
    "/preparation/:path*",
    "/cover-letters/:path*", "/resume-editor/:path*", "/notifications/:path*",
    "/admin/:path*", "/settings/:path*", "/dashboard/:path*", "/resumes/:path*", "/jobs/:path*", "/compare/:path*",
    "/applications/:path*", "/placement/:path*", "/profile/:path*",
    "/recommendations/:path*", "/interview-practice/:path*",
  ],
};

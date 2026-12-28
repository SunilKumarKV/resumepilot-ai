import { NextResponse, type NextRequest } from "next/server";

import { pagePolicy } from "../security-headers";
import { showSampleContent } from "../site-config";

export function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  const sampleAsset = ["/sample-resume.pdf", "/comparison-preview-light.webp", "/comparison-preview-dark.webp"].includes(path);
  const practiceRecommendations = path === "/recommendations" && request.nextUrl.searchParams.get("practice") === "true";
  if ((sampleAsset || practiceRecommendations) && !showSampleContent()) {
    return new NextResponse(null, { status: 404 });
  }
  if (sampleAsset) return NextResponse.next();
  const headers = new Headers(request.headers);
  headers.set("x-resumepilot-return-path", request.nextUrl.pathname + request.nextUrl.search);
  const nonce = crypto.randomUUID();
  const policy = pagePolicy(nonce);
  headers.set("x-resumepilot-nonce", nonce);
  // Next reads the request CSP to nonce its framework and hydration scripts.
  headers.set("Content-Security-Policy", policy);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set(process.env.CSP_ENFORCE === "true"
    ? "Content-Security-Policy" : "Content-Security-Policy-Report-Only", policy);
  return response;
}

export const config = {
  matcher: [
    "/sample-resume.pdf", "/comparison-preview-light.webp", "/comparison-preview-dark.webp",
    "/((?!api(?:/|$)|_next(?:/|$)|.*\\.[^/]+$).*)",
  ],
};

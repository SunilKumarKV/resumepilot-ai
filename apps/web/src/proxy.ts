import { NextResponse, type NextRequest } from "next/server";

import { pagePolicy } from "../security-headers";
import { showSampleContent } from "../site-config";

const sampleAssets = new Set([
  "/sample-resume.pdf", "/comparison-preview-light.webp", "/comparison-preview-dark.webp", "/resumepilot-preview.webp",
]);

export function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  const imageOptimizer = path === "/_next/image";
  const image = request.nextUrl.searchParams.get("url");
  let assetPath = path;
  try {
    if (imageOptimizer && image) assetPath = new URL(image, request.nextUrl.origin).pathname;
    assetPath = decodeURIComponent(assetPath);
  } catch {
    return new NextResponse(null, { status: 400 });
  }
  const sampleAsset = sampleAssets.has(assetPath);
  const practiceRecommendations = path === "/recommendations" && request.nextUrl.searchParams.get("practice") === "true";
  if ((sampleAsset || practiceRecommendations || assetPath === "/sample-comparison") && !showSampleContent()) {
    return new NextResponse(null, { status: 404 });
  }
  if (sampleAsset || imageOptimizer || /\.[^/]+$/.test(path)) return NextResponse.next();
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
    "/_next/image",
    "/((?!api(?:/|$)|_next(?:/|$)).*)",
  ],
};

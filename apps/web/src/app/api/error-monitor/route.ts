let nextReport = 0;

export async function POST(request: Request) {
  const destination = process.env.ERROR_MONITOR_URL;
  if (!destination) return new Response(null, { status: 204 });

  let origin: URL;
  let endpoint: URL;
  try {
    origin = new URL(request.url);
    endpoint = new URL(destination);
  } catch {
    return new Response(null, { status: 204 });
  }
  if (request.headers.get("origin") !== (process.env.PUBLIC_SITE_URL ?? origin.origin) || endpoint.protocol !== "https:") {
    return new Response(null, { status: 204 });
  }
  if (Date.now() >= nextReport) {
    nextReport = Date.now() + 1000;
    await fetch(endpoint, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ service: "resumepilot-web", event: "route_error", at: new Date().toISOString() }),
      redirect: "error", signal: AbortSignal.timeout(2000),
    }).catch(() => undefined);
  }
  return new Response(null, { status: 204 });
}

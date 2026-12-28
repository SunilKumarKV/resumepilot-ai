import assert from "node:assert/strict";
import { createServer } from "node:http";
import test from "node:test";
import { ExpressAdapter } from "@nestjs/platform-express";
import { configureSecurity } from "../dist/config/security.js";

for (const NODE_ENV of ["production", "test"]) {
  test(`API security headers and CORS in ${NODE_ENV}`, async () => {
    const adapter = new ExpressAdapter();
    const app = adapter.getInstance();
    const WEB_ORIGIN = "https://app.example.test";
    configureSecurity(adapter, { NODE_ENV, WEB_ORIGIN });
    app.get("/health", (_req, res) => res.send({ status: "ok" }));
    const server = createServer(app);
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    try {
      const endpoint = `http://127.0.0.1:${server.address().port}/health`;
      for (const origin of [WEB_ORIGIN, "https://wrong.example.test"]) {
        const response = await fetch(endpoint, { headers: { Origin: origin } });
        assert.deepEqual(await response.json(), { status: "ok" });
        assert.equal(response.headers.get("access-control-allow-origin"), origin === WEB_ORIGIN ? origin : null);
        assert.equal(response.headers.get("x-content-type-options"), "nosniff");
        assert.equal(response.headers.get("referrer-policy"), "no-referrer");
        assert.equal(response.headers.get("content-security-policy"), "frame-ancestors 'none'");
        assert.equal(response.headers.get("strict-transport-security"), NODE_ENV === "production" ? "max-age=15552000" : null);
      }
    } finally {
      await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    }
  });
}

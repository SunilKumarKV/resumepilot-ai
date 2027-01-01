import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { test } from "node:test";
import { Logger } from "@nestjs/common";
import { AnalysisRateException, AttemptLimit } from "../dist/accounts/attempt-limit.js";
import { signedClientIp } from "../dist/accounts/signed-client-ip.js";
import { loadEnvironment } from "../dist/config/environment.js";

const secret = "synthetic-internal-proxy-secret-00000";
const now = 1_800_000_000_000;

function signed(ip, timestamp = Date.now(), key = secret) {
  const payload = `v1;${timestamp};${ip}`;
  return `${payload};${createHmac("sha256", key).update(payload).digest("hex")}`;
}

function request(headers = {}) {
  return { headers, socket: { remoteAddress: "::ffff:127.0.0.1" } };
}

function limiter(env = {}) {
  return new AttemptLimit({ NODE_ENV: "test", INTERNAL_PROXY_SECRET: secret, TRUSTED_PROXY_CIDRS: [], ...env }, {}, {});
}

test("signed client IPs are validated and produce canonical addresses", () => {
  assert.equal(signedClientIp(signed("203.0.113.4", now - 59_999), secret, now), "203.0.113.4");
  assert.equal(signedClientIp(signed("2001:0DB8:0:0:0:0:0:1", now), secret, now), "2001:db8::1");
  assert.equal(signedClientIp(signed("::ffff:203.0.113.4", now), secret, now), "203.0.113.4");
  for (const value of [
    undefined, "malformed", [signed("203.0.113.4", now)], signed("invalid", now),
    signed("203.0.113.4", now - 60_000), signed("203.0.113.4", now + 1),
    signed("203.0.113.4", now, "different-secret"), signed("203.0.113.4", now).replace(".4;", ".5;"),
    `${signed("203.0.113.4", now)}, ${signed("203.0.113.5", now)}`,
  ]) assert.equal(signedClientIp(value, secret, now), undefined);
  assert.equal(signedClientIp(signed("203.0.113.4", now), undefined, now), undefined);
});

test("missing or invalid signatures use the current ingress fallback", () => {
  const direct = limiter();
  const trusted = limiter({ TRUSTED_PROXY_HOPS: 1, TRUSTED_PROXY_CIDRS: ["127.0.0.1"] });
  for (const header of [undefined, "malformed", signed("203.0.113.6", Date.now() - 60_001), signed("203.0.113.6", Date.now(), "wrong")]) {
    const incoming = request({ "x-client-ip-signed": header, "x-forwarded-for": "203.0.113.1, 198.51.100.7" });
    assert.equal(direct.ip(incoming), "127.0.0.1");
    assert.equal(trusted.ip(incoming), "198.51.100.7");
  }
  assert.equal(trusted.ip(request({
    "x-client-ip-signed": signed("203.0.113.6"), "x-forwarded-for": "198.51.100.7",
  })), "203.0.113.6");
});

test("login request limits separate two signed visitors behind the same peer", async () => {
  const limits = limiter();
  const first = request({ "x-client-ip-signed": signed("203.0.113.1") });
  const second = request({ "x-client-ip-signed": signed("203.0.113.2") });
  const response = { setHeader() {} };
  for (let n = 0; n < 30; n++) await limits.consume("login", "ip", limits.ip(first), response);
  await assert.rejects(limits.consume("login", "ip", limits.ip(first), response), AnalysisRateException);
  await limits.consume("login", "ip", limits.ip(second), response);
});

test("the legacy secret is accepted with a warning and cannot override the new name", (t) => {
  const warn = t.mock.method(Logger.prototype, "warn", () => {});
  const legacy = "synthetic-legacy-proxy-secret-000000";
  const env = { ...process.env, NODE_ENV: "test", DATABASE_URL: "postgresql://test@localhost/test", SESSION_SECRET: legacy };
  delete env.INTERNAL_PROXY_SECRET;
  const prior = process.env;
  process.env = env;
  try {
    assert.equal(loadEnvironment().INTERNAL_PROXY_SECRET, legacy);
    assert.match(warn.mock.calls[0].arguments[0], /SESSION_SECRET is deprecated/);
    assert.ok(!warn.mock.calls[0].arguments[0].includes(legacy));
    process.env.INTERNAL_PROXY_SECRET = secret;
    assert.equal(loadEnvironment().INTERNAL_PROXY_SECRET, secret);
    process.env.INTERNAL_PROXY_SECRET = "short";
    assert.throws(() => loadEnvironment(), /INTERNAL_PROXY_SECRET/);
  } finally {
    process.env = prior;
  }
});

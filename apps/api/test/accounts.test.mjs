import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { test } from "node:test";
import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "../dist/app.module.js";
import { DatabaseService } from "../dist/database/database.module.js";

const origin = process.env.WEB_ORIGIN ?? "http://localhost:3000";
const password = "Synthetic-Password-2026";

async function startApp(t) {
  const app = await NestFactory.create(AppModule, { logger: false, abortOnError: false });
  const database = app.get(DatabaseService);
  const emails = new Set();
  t.after(async () => {
    try {
      await database.user.deleteMany({ where: { email: { in: [...emails] } } });
    } finally {
      await app.close();
    }
  });
  await app.listen(0, "127.0.0.1");
  const baseUrl = await app.getUrl();

  function request(path, { method = "GET", body, cookie, requestOrigin = origin } = {}) {
    const headers = {};
    if (requestOrigin) headers.Origin = requestOrigin;
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (cookie) headers.Cookie = cookie;
    return fetch(new URL(path, baseUrl), {
      method, headers, body: JSON.stringify(body), signal: AbortSignal.timeout(5000),
    });
  }

  function newEmail() {
    const email = `candidate-${randomUUID()}@example.test`;
    emails.add(email);
    return email;
  }

  function register(email, displayName = "Candidate") {
    return request("/auth/register", { method: "POST", body: { email, password, displayName } });
  }

  function login(email, suppliedPassword = password) {
    return request("/auth/login", { method: "POST", body: { email, password: suppliedPassword } });
  }

  return { database, newEmail, request, register, login };
}

function sessionCookie(response) {
  const cookie = response.headers.get("set-cookie");
  assert.match(cookie, /; Max-Age=604800; Path=\/; HttpOnly; SameSite=Lax/);
  return cookie.split(";")[0];
}

test("registration normalizes email, stores an Argon2id hash, and creates one profile", async (t) => {
  const { database, newEmail, register } = await startApp(t);
  const email = newEmail();
  const registered = await register(`  ${email.toUpperCase()}  `, "  Candidate A  ");
  assert.equal(registered.status, 201);
  const account = await registered.json();
  assert.equal(typeof account.message, "string");

  const user = await database.user.findUniqueOrThrow({ where: { email }, include: { profile: true } });
  assert.match(user.passwordHash, /^\$argon2id\$/);
  assert.equal(user.profile.displayName, "Candidate A");
  assert.deepEqual(user.profile.targetRoles, []);
  assert.equal(user.profile.experience, null);

  const duplicate = await register(email);
  assert.equal(duplicate.status, 201);
  assert.deepEqual(await duplicate.json(), account);
});

test("login failures are generic and both auth endpoints limit repeated attempts", async (t) => {
  const { newEmail, register, login } = await startApp(t);
  const email = newEmail();
  assert.equal((await register(email)).status, 201);

  const wrongPassword = await login(email, "wrong password");
  const unknownEmail = await login(newEmail());
  assert.equal(wrongPassword.status, 401);
  assert.equal(unknownEmail.status, 401);
  assert.deepEqual(await wrongPassword.json(), await unknownEmail.json());
  assert.equal(wrongPassword.headers.get("set-cookie"), null);

  for (let attempt = 0; attempt < 4; attempt++) {
    assert.equal((await login(email.toUpperCase(), "wrong password")).status, 401);
    assert.equal((await register(email)).status, 201);
  }

  const limited = await login(email);
  assert.equal(limited.status, 429);
  assert.ok(Number(limited.headers.get("retry-after")) > 0);
  assert.equal((await register(email.toUpperCase())).status, 429);
});

test("sessions require a valid digest, expire, and are revoked on logout", async (t) => {
  const { database, newEmail, request, register, login } = await startApp(t);
  const email = newEmail();
  assert.equal((await register(email)).status, 201);
  for (const path of ["/auth/me", "/profile"]) {
    assert.equal((await request(path)).status, 401);
  }
  assert.equal((await request("/profile", { method: "PATCH", body: { displayName: "Guest" } })).status, 401);

  const signedIn = await login(email.toUpperCase());
  assert.equal(signedIn.status, 200);
  const user = await signedIn.json();
  assert.deepEqual(user, { id: user.id, email });
  const cookie = sessionCookie(signedIn);
  const token = cookie.slice(cookie.indexOf("=") + 1);
  const tokenDigest = createHash("sha256").update(token).digest("hex");
  const session = await database.session.findUniqueOrThrow({ where: { tokenDigest } });
  assert.equal(session.userId, user.id);
  assert.equal(await database.session.findUnique({ where: { tokenDigest: token } }), null);

  assert.deepEqual(await (await request("/auth/me", { cookie })).json(), user);
  assert.equal((await request("/auth/me", { cookie: `${cookie.slice(0, -1)}!` })).status, 401);
  await database.session.update({ where: { tokenDigest }, data: { expiresAt: new Date(Date.now() - 1000) } });
  assert.equal((await request("/profile", { cookie })).status, 401);

  const secondCookie = sessionCookie(await login(email));
  const logout = await request("/auth/logout", { method: "POST", cookie: secondCookie });
  assert.equal(logout.status, 204);
  assert.match(logout.headers.get("set-cookie"), /=; Max-Age=0; Path=\/; HttpOnly; SameSite=Lax/);
  assert.equal((await request("/profile", { cookie: secondCookie })).status, 401);
  assert.equal(await database.session.count({ where: { userId: user.id } }), 0);
});

test("each candidate reads and updates only their own profile", async (t) => {
  const { newEmail, request, register, login } = await startApp(t);
  const emailA = newEmail();
  const emailB = newEmail();
  await register(emailA, "Candidate A");
  await register(emailB, "Candidate B");
  const loginA = await login(emailA);
  const loginB = await login(emailB);
  const cookieA = sessionCookie(loginA);
  const cookieB = sessionCookie(loginB);
  const candidateA = await loginA.json();
  const candidateB = await loginB.json();

  const profileA = { displayName: "Asha", targetRoles: ["Frontend developer"], experience: "student" };
  const profileB = { displayName: "Bala", targetRoles: ["Data analyst"], experience: "fresher" };
  for (const [cookie, body] of [[cookieA, profileA], [cookieB, profileB]]) {
    const response = await request("/profile", { method: "PATCH", cookie, body });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { preferredLocations: [], preferredWorkModes: [], preferredEmploymentTypes: [], ...body });
  }

  const forged = await request("/profile", {
    method: "PATCH", cookie: cookieA, body: { userId: candidateB.id, displayName: "Changed" },
  });
  assert.equal(forged.status, 400);
  for (const [cookie, profile, otherUser] of [[cookieA, profileA, candidateB], [cookieB, profileB, candidateA]]) {
    const response = await request(`/profile?userId=${otherUser.id}`, { cookie });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { preferredLocations: [], preferredWorkModes: [], preferredEmploymentTypes: [], ...profile });
  }
});

test("invalid input and unexpected or missing Origins are rejected", async (t) => {
  const { newEmail, request, register, login } = await startApp(t);
  const email = newEmail();
  const credentials = { email, password, displayName: "Candidate" };
  for (const path of ["/auth/register", "/auth/login", "/auth/logout"]) {
    assert.equal((await request(path, {
      method: "POST", body: credentials, requestOrigin: "https://other.example",
    })).status, 403);
  }

  const invalidRegistration = await request("/auth/register", {
    method: "POST", body: { ...credentials, password: "too short", displayName: " " },
  });
  assert.equal(invalidRegistration.status, 400);
  assert.ok((await invalidRegistration.json()).fields.password);
  assert.equal((await register(email)).status, 201);
  const cookie = sessionCookie(await login(email));

  const body = { displayName: " ", targetRoles: ["x".repeat(81)], experience: "expert" };
  const invalidProfile = await request("/profile", { method: "PATCH", cookie, body });
  assert.equal(invalidProfile.status, 400);
  assert.deepEqual(Object.keys((await invalidProfile.json()).fields).sort(), ["displayName", "experience", "targetRoles"]);

  for (const requestOrigin of ["https://other.example", null]) {
    assert.equal((await request("/profile", {
      method: "PATCH", cookie, body: { displayName: "Changed" }, requestOrigin,
    })).status, 403);
  }
  assert.equal((await request("/auth/logout", {
    method: "POST", cookie, requestOrigin: "https://other.example",
  })).status, 403);
  assert.equal((await request("/auth/me", { cookie })).status, 200);
});

test("production issues and clears a Secure host-only session cookie", async (t) => {
  const productionOrigin = "https://resume.example.test";
  const environment = { NODE_ENV: "production", AI_PROVIDER: "disabled", WEB_ORIGIN: productionOrigin, PUBLIC_SITE_URL: "https://example.test", INTERNAL_PROXY_SECRET: "synthetic-test-proxy-secret-000000", JOB_EMBEDDINGS: "disabled",
    SHOW_SAMPLE_CONTENT: "false",
    BILLING_MODE: "disabled", MAIL_DRIVER: "off", ALLOW_NO_EMAIL_IN_PRODUCTION: "true" };
  const originalEnvironment = Object.fromEntries(
    Object.keys(environment).map((key) => [key, process.env[key]]),
  );
  Object.assign(process.env, environment);
  let client;
  try {
    client = await startApp(t);
  } finally {
    for (const [key, value] of Object.entries(originalEnvironment)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }

  const { request, newEmail } = client;
  const email = newEmail();
  const registered = await request("/auth/register", {
    method: "POST", requestOrigin: productionOrigin, body: { email, password, displayName: "Candidate" },
  });
  assert.equal(registered.status, 201);
  const login = await request("/auth/login", {
    method: "POST", requestOrigin: productionOrigin, body: { email, password },
  });
  assert.equal(login.status, 200);
  const setCookie = login.headers.get("set-cookie");
  assert.match(setCookie, /^__Host-resumepilot_session=[^;]+; Max-Age=604800; Path=\/; HttpOnly; SameSite=Lax; Secure$/);
  const logout = await request("/auth/logout", {
    method: "POST", requestOrigin: productionOrigin, cookie: setCookie.split(";")[0],
  });
  assert.equal(logout.status, 204);
  assert.match(logout.headers.get("set-cookie"), /^__Host-resumepilot_session=; Max-Age=0; Path=\/; HttpOnly; SameSite=Lax; Secure$/);
});

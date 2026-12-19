import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "../dist/app.module.js";
import { DatabaseService } from "../dist/database/database.module.js";

async function setup(t) {
  const app = await NestFactory.create(AppModule, { logger: false, abortOnError: false });
  const db = app.get(DatabaseService);
  const emails = [];
  t.after(async () => {
    try { await db.user.deleteMany({ where: { email: { in: emails } } }); }
    finally { await app.close(); }
  });
  await app.listen(0, "127.0.0.1");
  const base = await app.getUrl();
  async function send(path, method = "GET", body, cookie, origin = process.env.WEB_ORIGIN ?? "http://localhost:3000") {
    const headers = new Headers({ Origin: origin });
    if (cookie) headers.set("Cookie", cookie);
    if (body !== undefined) headers.set("Content-Type", "application/json");
    return fetch(new URL(path, base), { method, headers, body: JSON.stringify(body), signal: AbortSignal.timeout(10_000) });
  }
  async function candidate() {
    const email = `career-${randomUUID()}@example.test`;
    emails.push(email);
    const input = { email, password: "Synthetic-Career-2026" };
    assert.equal((await send("/auth/register", "POST", { ...input, displayName: "Synthetic Candidate" })).status, 201);
    const response = await send("/auth/login", "POST", input);
    assert.equal(response.status, 200);
    return { id: (await response.json()).id, cookie: response.headers.get("set-cookie").split(";")[0] };
  }
  return { db, send, candidate };
}

test("keeps career threads private, validates sends, exports messages and cascades deletions", async (t) => {
  const { db, send, candidate } = await setup(t);
  const owner = await candidate();
  const other = await candidate();
  const base = "/career/threads";
  const create = () => send(base, "POST", { title: "Support practice", role: "IT support" }, owner.cookie);
  const response = await create();
  assert.equal(response.status, 201);
  const { id } = await response.json();
  const path = `${base}/${id}`;
  const input = { question: "How can I practice troubleshooting?", provider: "fake", consent: true, turns: 0 };
  assert.equal((await send(base)).status, 401);
  assert.deepEqual((await (await send(base, "GET", undefined, other.cookie)).json()).threads, []);
  assert.equal((await send(path, "GET", undefined, other.cookie)).status, 404);
  assert.equal((await send(path, "DELETE", undefined, other.cookie)).status, 404);
  assert.equal((await send(`${path}/messages`, "POST", input, other.cookie)).status, 404);
  assert.equal((await send(`${path}/messages`, "POST", input, owner.cookie, "https://invalid.example")).status, 403);
  assert.equal((await send(`${path}/messages`, "POST", { ...input, question: "x".repeat(601) }, owner.cookie)).status, 400);
  assert.equal((await send(`${path}/messages`, "POST", { ...input, consent: false }, owner.cookie)).status, 400);
  assert.equal(await db.careerThreadMessage.count({ where: { threadId: id } }), 0);
  const result = await send(`${path}/messages`, "POST", input, owner.cookie);
  assert.equal(result.status, 201);
  const saved = await result.json();
  assert.deepEqual(saved.messages.map(({ speaker }) => speaker), ["candidate", "assistant"]);
  assert.match(saved.messages[1].content, /Source: IT support/);
  assert.deepEqual(await (await send(path, "GET", undefined, owner.cookie)).json(), saved);
  assert.equal((await send(`${path}/messages`, "POST", input, owner.cookie)).status, 409);

  const followup = await send(`${path}/messages`, "POST", {
    ...input, question: "What should I practice next?", turns: 1,
  }, owner.cookie);
  assert.equal(followup.status, 201);
  assert.deepEqual((await followup.json()).messages.map(({ position }) => position), [0, 1, 2, 3]);

  const exported = await (await send("/account/export", "GET", undefined, owner.cookie)).json();
  assert.equal(exported.careerThreads[0].messages.length, 4);
  assert.equal((await send(path, "DELETE", undefined, owner.cookie)).status, 204);
  assert.equal(await db.careerThreadMessage.count({ where: { threadId: id } }), 0);

  const retained = await (await create()).json();
  await db.careerThreadMessage.create({ data: { threadId: retained.id, position: 0, speaker: "candidate", content: "Synthetic question" } });
  await db.careerThread.update({ where: { id: retained.id }, data: { turns: 10 } });
  assert.equal((await send(`${base}/${retained.id}/messages`, "POST", { ...input, turns: 10 }, owner.cookie)).status, 409);
  assert.equal((await send("/account", "DELETE", { currentPassword: "Synthetic-Career-2026" }, owner.cookie)).status, 204);
  assert.equal(await db.careerThread.count({ where: { id: retained.id } }), 0);
  assert.equal(await db.careerThreadMessage.count({ where: { threadId: retained.id } }), 0);
});

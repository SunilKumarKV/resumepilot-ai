import assert from "node:assert/strict";
import test from "node:test";
import { SavedExternalJobsController } from "../dist/jobs/saved-external-jobs.js";

test("stores user-entered job links without fetching and scopes access to the owner", async () => {
  let saved;
  const db = { savedExternalJob: {
    create: async ({ data }) => { saved = { id: "job", ...data }; return saved; },
    findMany: async ({ where }) => saved?.userId === where.userId ? [saved] : [],
    deleteMany: async ({ where }) => ({ count: Number(saved?.userId === where.userId && saved?.id === where.id) }),
  } };
  const controller = new SavedExternalJobsController(db);
  const owner = { candidate: { id: "owner" } };
  const other = { candidate: { id: "other" } };
  const url = "https://www.linkedin.com/jobs/view/123";
  const created = await controller.create(owner, { url });
  assert.deepEqual(created, { id: "job", userId: "owner", url });
  assert.deepEqual(await controller.list(other), []);
  await assert.rejects(controller.remove(other, "job"), { status: 404 });
  assert.deepEqual(await controller.remove(owner, "job"), { removed: true });
  assert.throws(() => controller.create(owner, { url: "javascript:alert(1)" }), { status: 400 });
});

test("saved links with an accessible closed listing retain their URL and expose closure", async () => {
  const url = "https://careers.example.test/job";
  const otherUrl = "https://careers.example.test/other";
  const nowOpenUrl = "https://careers.example.test/also-open";
  const owner = { candidate: { id: "owner" } };
  const db = {
    savedExternalJob: { findMany: async () => [{ url }, { url: otherUrl }, { url: nowOpenUrl }] },
    campusJob: { findMany: async ({ where }) => {
      assert.deepEqual(where.applicationUrl.in, [url, otherUrl, nowOpenUrl]);
      assert.equal(where.OR[1].cell.is.memberships.some.userId, owner.candidate.id);
      return [
        { applicationUrl: url, status: "closed", closingDate: null },
        { applicationUrl: nowOpenUrl, status: "closed", closingDate: null },
        { applicationUrl: nowOpenUrl, status: "published", closingDate: null },
      ];
    } },
  };
  assert.deepEqual(await new SavedExternalJobsController(db).list(owner), [
    { url, availability: "closed" }, { url: otherUrl }, { url: nowOpenUrl },
  ]);
});

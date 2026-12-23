import assert from "node:assert/strict";
import test from "node:test";
import { JobSourceCompaniesController } from "../dist/admin/job-source-companies.js";

test("company registration rejects URLs, canonicalizes slugs, and records the administrator", async () => {
  const controller = new JobSourceCompaniesController({ jobSourceCompany: { create: ({ data }) => data } });
  const request = { candidate: { id: "operator" } };
  const fields = { provider: "greenhouse", displayName: "Example" };
  await assert.rejects(controller.add(request, { ...fields, slug: "https://example.test/board" }), { status: 400 });
  assert.deepEqual(await controller.add(request, { ...fields, slug: "Example-Jobs" }), {
    ...fields, slug: "example-jobs", notes: "", createdBy: "operator",
  });
});

test("disabling and removing close only that company's published imported listings", async () => {
  const calls = [];
  const tx = {
    $queryRaw: () => [{ id: "board" }],
    campusJob: { updateMany: (query) => calls.push(query) },
    jobSourceCompany: { update: (query) => calls.push(query), delete: (query) => calls.push(query) },
  };
  const controller = new JobSourceCompaniesController({ $transaction: (action) => action(tx) });
  const close = { where: { provider: "company:board", status: "published", cellId: null }, data: { status: "closed" } };
  await controller.toggle("board", { enabled: false });
  assert.throws(() => controller.toggle("board", { enabled: true }), { status: 400 });
  const decision = { permissionBasis: "company_permission", permissionNote: "Company approved this board." };
  await controller.toggle("board", { enabled: true, ...decision });
  await controller.remove("board");
  assert.deepEqual(calls, [close, { where: { id: "board" }, data: { enabled: false } },
    { where: { id: "board" }, data: { enabled: true, ...decision } }, close, { where: { id: "board" } }]);
});

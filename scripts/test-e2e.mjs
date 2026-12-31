import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));

function run(args, env) {
  const result = spawnSync("pnpm", args, { cwd: root, env, stdio: "inherit" });
  if (result.error) throw result.error;
  return result.status ?? 1;
}

if (process.env.E2E_BASE_URL) {
  process.exitCode = run(["exec", "playwright", "test"], process.env);
} else {
  const env = {
    ...process.env,
    API_INTERNAL_ORIGIN: "http://127.0.0.1:44009",
    NEXT_DIST_DIR: ".next",
    SHOW_SAMPLE_CONTENT: "true",
    RESUMEPILOT_LOCAL_BROWSER_TEST: "true",
    PUBLIC_SITE_URL: "",
    WEB_INDEXABLE: "false",
  };
  const buildStatus = run(["build"], env);
  if (buildStatus !== 0) {
    process.exitCode = buildStatus;
  } else {
    process.exitCode = run(["exec", "playwright", "test"], env);
  }
}

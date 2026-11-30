import { spawnSync } from "node:child_process";
import { copyFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, REPO_ROOT, tempDir } from "./helpers.js";

afterEach(cleanup);

describe("Local onboarding", () => {
  it("gives build guidance through committed launchers before any dist files exist", async () => {
    for (const path of [
      "packages/cli/bin/anvilmark.mjs",
      "packages/mcp/bin/anvilmark-project-mcp.mjs",
    ]) {
      const root = await tempDir();
      await mkdir(join(root, "bin"));
      const entry = join(root, "bin/start.mjs");
      await copyFile(join(REPO_ROOT, path), entry);
      const result = spawnSync(process.execPath, [entry, "--help"], {
        encoding: "utf8",
      });
      expect(result.status).toBe(2);
      expect(result.stdout).toBe("");
      expect(result.stderr).toContain("node scripts/setup.mjs");
      expect(result.stderr).not.toContain("ERR_MODULE_NOT_FOUND");
    }
  });

  it("reports unavailable prerequisites without disclosing environment secrets", () => {
    const result = spawnSync(
      process.execPath,
      [join(REPO_ROOT, "scripts/doctor.mjs"), "--json"],
      {
        cwd: REPO_ROOT,
        encoding: "utf8",
        timeout: 30000,
        env: {
          PATH: "",
          HOME: process.env.HOME,
          TEST_SECRET: "synthetic-private-value-never-print",
        },
      },
    );
    expect(result.status).toBe(1);
    const report = JSON.parse(result.stdout);
    expect(report.checks.find((c: { id: string }) => c.id === "pnpm").ok).toBe(
      false,
    );
    expect(
      report.optional.every(
        (t: { required: boolean; available_on_path: boolean }) =>
          !t.required && !t.available_on_path,
      ),
    ).toBe(true);
    expect(result.stdout + result.stderr).not.toContain(
      "synthetic-private-value-never-print",
    );
  });
});

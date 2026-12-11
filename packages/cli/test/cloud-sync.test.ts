import { createServer } from "node:http";
import { stat } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

import * as conformance from "../src/conformance.js";
import { validateTelemetryDetails } from "../src/commands/push.js";
import { ATLAS, cleanup, cli, scriptedIo, tempDir } from "./helpers.js";

afterEach(cleanup);

describe("cloud sync commands (login, whoami, logout, push)", () => {
  it("authenticates, sets 0o600 mode, and saves credentials outside the repository", async () => {
    const root = await tempDir("anvilmark-repo-");
    const configHome = await tempDir("anvilmark-config-");

    const io = scriptedIo({
      cwd: root,
      env: { ANVILMARK_CONFIG_HOME: configHome },
    });

    const code = await cli(
      ["login", "--token", "am_live_test_session_token_1234"],
      io,
    );
    expect(code).toBe(0);
    expect(io.out()).toContain("Logged in to ANVILMARK console");
    expect(io.out()).toContain("am_liv...1234");
    expect(io.err()).toBe("");

    // Assert credentials file mode is 0o600 (owner read/write only)
    const credPath = join(configHome, "credentials.json");
    const info = await stat(credPath);
    // On POSIX, lower 9 bits represent file permissions
    expect(info.mode & 0o777).toBe(0o600);

    // Whoami check
    const whoamiIo = scriptedIo({
      cwd: root,
      env: { ANVILMARK_CONFIG_HOME: configHome },
    });
    const whoamiCode = await cli(["login", "--whoami"], whoamiIo);
    expect(whoamiCode).toBe(0);
    expect(whoamiIo.out()).toContain("ANVILMARK Authentication Status:");
    expect(whoamiIo.out()).toContain("am_liv...1234");

    // Logout check
    const logoutIo = scriptedIo({
      cwd: root,
      env: { ANVILMARK_CONFIG_HOME: configHome },
    });
    const logoutCode = await cli(["login", "--logout"], logoutIo);
    expect(logoutCode).toBe(0);
    expect(logoutIo.out()).toContain("Logged out from ANVILMARK console");

    // Whoami after logout
    const postLogoutIo = scriptedIo({
      cwd: root,
      env: { ANVILMARK_CONFIG_HOME: configHome },
    });
    await cli(["login", "--whoami"], postLogoutIo);
    expect(postLogoutIo.out()).toContain("Not logged in");
  });

  it("refuses login without a token", async () => {
    const root = await tempDir();
    const io = scriptedIo({ cwd: root });
    const code = await cli(["login"], io);
    expect(code).toBe(2);
    expect(io.err()).toContain("missing --token argument");
  });

  it("refuses credentials path that is inside a project directory", async () => {
    const root = await tempDir();
    // Initialize a project
    await cli(["init", "--from-contract", ATLAS], scriptedIo({ cwd: root }));

    // Try setting config home inside the project
    const insideProject = join(root, "config");
    const io = scriptedIo({
      cwd: root,
      env: { ANVILMARK_CONFIG_HOME: insideProject },
    });

    const code = await cli(["login", "--token", "am_live_123"], io);
    expect(code).toBe(1);
    expect(io.err()).toContain("credentials must live outside repositories");
  });

  it("refuses push when not logged in and no token provided", async () => {
    const root = await tempDir();
    const emptyConfig = await tempDir();
    await cli(["init", "--from-contract", ATLAS], scriptedIo({ cwd: root }));

    const io = scriptedIo({
      cwd: root,
      env: { ANVILMARK_CONFIG_HOME: emptyConfig },
    });

    const code = await cli(["push"], io);
    expect(code).toBe(1);
    expect(io.err()).toContain("Not logged in to ANVILMARK console");
  });

  it("refuses push in non-interactive environment without --yes (enforcing outbound consent)", async () => {
    const root = await tempDir();
    await cli(["init", "--from-contract", ATLAS], scriptedIo({ cwd: root }));

    const io = scriptedIo({
      cwd: root,
      interactive: false,
    });

    const code = await cli(["push", "--token", "am_live_token"], io);
    expect(code).toBe(1);
    expect(io.err()).toContain(
      "requires interactive confirmation or the --yes flag",
    );
  });

  it("strictly pins outbound payload shape: only project, commit, status, counts - no source or file contents", async () => {
    const root = await tempDir();
    await cli(["init", "--from-contract", ATLAS], scriptedIo({ cwd: root }));

    let capturedHeaders: Record<string, string | string[] | undefined> = {};
    let capturedBody: Record<string, unknown> = {};

    const server = createServer(async (req, res) => {
      capturedHeaders = req.headers;
      const chunks: Buffer[] = [];
      for await (const chunk of req) {
        chunks.push(chunk as Buffer);
      }
      const raw = Buffer.concat(chunks).toString("utf8");
      capturedBody = JSON.parse(raw);

      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true, runId: "test_run_123" }));
    });

    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", () => resolve());
    });

    const address = server.address();
    const port = typeof address === "object" && address ? address.port : 0;
    const endpoint = `http://127.0.0.1:${port}`;

    try {
      const io = scriptedIo({
        cwd: root,
        interactive: false,
      });

      const code = await cli(
        [
          "push",
          "--endpoint",
          endpoint,
          "--token",
          "am_live_test_pinned_token_456",
          "--yes",
        ],
        io,
      );

      expect(code).toBe(0);
      expect(io.out()).toContain(
        "Conformance telemetry transmitted to ANVILMARK console",
      );
      expect(io.err()).toBe("");

      // 1. Assert Authentication Header is passed
      expect(capturedHeaders["authorization"]).toBe(
        "Bearer am_live_test_pinned_token_456",
      );

      // 2. PIN THE EXACT PAYLOAD KEYS: strictly 5 fields, no more, no less
      const keys = Object.keys(capturedBody).sort();
      expect(keys).toEqual([
        "agentTrigger",
        "commitSha",
        "details",
        "projectId",
        "status",
      ]);

      // 3. Assert values
      expect(capturedBody.projectId).toBe("atlas-support-desk");
      expect(typeof capturedBody.commitSha).toBe("string");
      expect(capturedBody.commitSha).toMatch(/^[0-9a-fA-F]{7,40}$/);
      expect(["pass", "fail", "warn"]).toContain(capturedBody.status);
      expect(capturedBody.agentTrigger).toBe("Local CLI (anvilmark push)");

      // 4. Assert ZERO source code egress
      expect(capturedBody).not.toHaveProperty("source");
      expect(capturedBody).not.toHaveProperty("code");
      expect(capturedBody).not.toHaveProperty("files");
      expect(capturedBody).not.toHaveProperty("file_contents");
      expect(capturedBody).not.toHaveProperty("ast");

      // 5. Assert details contains only counts / summaries, not raw source paths
      const details = String(capturedBody.details);
      expect(details).not.toContain("/Users/");
      expect(details).not.toContain(".ts");
      expect(details).not.toContain(".py");
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it("handles push gracefully with connection failure without crashing", async () => {
    const root = await tempDir();
    await cli(["init", "--from-contract", ATLAS], scriptedIo({ cwd: root }));

    const io = scriptedIo({
      cwd: root,
      interactive: false,
      env: { ANVILMARK_API_URL: "http://127.0.0.1:59999" },
    });

    const code = await cli(["push", "--token", "am_live_test", "--yes"], io);
    expect(code).toBe(1);
    expect(io.err()).toContain("Connection failed to http://127.0.0.1:59999");
  });

  it("stands up a mock HTTP server, runs push with --dry-run, and asserts zero requests received while stdout contains payload keys", async () => {
    const root = await tempDir();
    await cli(["init", "--from-contract", ATLAS], scriptedIo({ cwd: root }));

    let requestCount = 0;
    let socketCount = 0;

    const server = createServer(async (_req, res) => {
      requestCount++;
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true }));
    });
    server.on("connection", () => {
      socketCount++;
    });

    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", () => resolve());
    });

    const address = server.address();
    const port = typeof address === "object" && address ? address.port : 0;
    const endpoint = `http://127.0.0.1:${port}`;

    try {
      const io = scriptedIo({
        cwd: root,
        interactive: false,
      });

      const code = await cli(
        [
          "push",
          "--endpoint",
          endpoint,
          "--token",
          "am_live_test_pinned_token_456",
          "--dry-run",
        ],
        io,
      );

      expect(code).toBe(0);
      expect(io.err()).toBe("");

      // 1. Assert the server received ZERO requests and ZERO sockets were opened
      expect(requestCount).toBe(0);
      expect(socketCount).toBe(0);

      // 2. Assert destination URL is printed
      const out = io.out();
      expect(out).toContain(`${endpoint}/api/runs`);

      // 3. Assert stdout contains the exact payload keys
      const keys = [
        "agentTrigger",
        "commitSha",
        "details",
        "projectId",
        "status",
      ];
      for (const key of keys) {
        expect(out).toContain(key);
      }

      // 4. Assert values are present in payload
      expect(out).toContain("atlas-support-desk");
      expect(out).toContain("Local CLI (anvilmark push)");
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it("requires credentials for push even with --dry-run", async () => {
    const root = await tempDir();
    const emptyConfig = await tempDir();
    await cli(["init", "--from-contract", ATLAS], scriptedIo({ cwd: root }));

    const io = scriptedIo({
      cwd: root,
      interactive: false,
      env: { ANVILMARK_CONFIG_HOME: emptyConfig },
    });

    const code = await cli(["push", "--dry-run"], io);
    expect(code).toBe(1);
    expect(io.err()).toContain("Not logged in to ANVILMARK console");
  });

  it("client refuses a details string containing 'src/app.ts'", async () => {
    const root = await tempDir();
    await cli(["init", "--from-contract", ATLAS], scriptedIo({ cwd: root }));

    let requestReceived = false;
    const server = createServer((_req, res) => {
      requestReceived = true;
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true, runId: "test_run_123" }));
    });

    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", () => resolve());
    });

    const address = server.address();
    const port = typeof address === "object" && address ? address.port : 0;
    const endpoint = `http://127.0.0.1:${port}`;

    const spy = vi
      .spyOn(conformance, "readStoredConformance")
      .mockResolvedValue({
        status: "valid",
        report: {
          summary: {
            total: 1,
            pass: 1,
            fail: 0,
            unknown: 0,
            not_applicable: 0,
            compliant: true,
          },
          conformance_hash: "src/app.ts_dummy_hash",
        },
      } as unknown as conformance.StoredConformance);

    try {
      const io = scriptedIo({
        cwd: root,
        interactive: false,
      });

      const code = await cli(
        [
          "push",
          "--endpoint",
          endpoint,
          "--token",
          "am_live_test_pinned_token_456",
          "--yes",
        ],
        io,
      );

      expect(code).toBe(1);
      expect(io.err()).toContain("telemetry details violates policy");
      expect(io.err()).toContain("src/app.ts");
      expect(requestReceived).toBe(false);

      // Direct validation function checks
      expect(validateTelemetryDetails("src/app.ts")).toBe(false);
      expect(validateTelemetryDetails("Violations found in src/app.ts")).toBe(
        false,
      );
      expect(validateTelemetryDetails("foo/bar.py")).toBe(false);
      expect(validateTelemetryDetails("foo\\bar")).toBe(false);
      expect(validateTelemetryDetails("line1\nline2")).toBe(false);
      expect(validateTelemetryDetails("a".repeat(501))).toBe(false);
      expect(validateTelemetryDetails("3/3 rules verified compliant.")).toBe(
        true,
      );
    } finally {
      spy.mockRestore();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it("completes browser loopback OAuth login (like Claude Code / Codex) and rejects tampered state", async () => {
    const root = await tempDir("anvilmark-loopback-repo-");
    const configHome = await tempDir("anvilmark-loopback-config-");
    const io = scriptedIo({
      cwd: root,
      env: { ANVILMARK_CONFIG_HOME: configHome },
      interactive: true,
    });

    const loginPromise = cli(
      [
        "login",
        "--endpoint",
        "https://anvilmark.vercel.app",
        "--no-open",
        "--timeout-ms",
        "10000",
      ],
      io,
    );

    // Wait until CLI prints the /cli-auth URL with port & state
    let authUrlStr = "";
    for (let i = 0; i < 60; i++) {
      const match = /Authorize URL:\s*(https:\/\/[^\s]+)/.exec(io.out());
      if (match?.[1]) {
        authUrlStr = match[1];
        break;
      }
      await new Promise((r) => setTimeout(r, 25));
    }
    expect(authUrlStr).toContain("https://anvilmark.vercel.app/cli-auth?");
    const parsedUrl = new URL(authUrlStr);
    const port = parsedUrl.searchParams.get("port");
    const state = parsedUrl.searchParams.get("state");
    expect(port).toBeTruthy();
    expect(state).toMatch(/^[a-f0-9]{48}$/);

    // 1. Tampered state must be rejected with 403
    const badRes = await fetch(`http://127.0.0.1:${port}/callback`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "https://anvilmark.vercel.app",
      },
      body: JSON.stringify({
        state: "0".repeat(48),
        access_token: "forged_token",
      }),
    });
    expect(badRes.status).toBe(403);

    // 2. Valid browser consent callback completes login & saves email
    const okRes = await fetch(`http://127.0.0.1:${port}/callback`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "https://anvilmark.vercel.app",
      },
      body: JSON.stringify({
        state,
        access_token: "sb_jwt_google_session_token_9999",
        refresh_token: "sb_refresh_token_9999",
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        email: "dev@example.com",
        user_id: "11111111-2222-3333-4444-555555555555",
      }),
    });
    expect(okRes.status).toBe(200);

    const exitCode = await loginPromise;
    expect(exitCode).toBe(0);
    expect(io.out()).toContain("dev@example.com");

    const whoamiIo = scriptedIo({
      cwd: root,
      env: { ANVILMARK_CONFIG_HOME: configHome },
    });
    await cli(["login", "--whoami"], whoamiIo);
    expect(whoamiIo.out()).toContain("Account:      dev@example.com");
  });

  it("supports one-time --code login and transmits metadata-only outcomes via anvilmark sync", async () => {
    const { repo } = await import("./slice-fixture.js");
    const { appendSliceOutcome } = await import("../src/commands/outcomes.js");

    const root = await repo();
    const configHome = await tempDir("anvilmark-sync-config-");

    await appendSliceOutcome(
      root,
      {
        slice_id: "auth-slice",
        status: "accepted",
        configured_model: "qwen3.5-9b",
        served_model: "qwen3.5-9b",
        provider: "am-server",
        task_category: "backend",
        path_prefix: "src",
        attempts: 1,
        retries: 0,
        input_tokens: 1200,
        output_tokens: 340,
        rework_ratio: 0.12,
        observed_usd: 0,
      },
      true,
      "2026-12-11T06:00:00.000Z",
    );

    let receivedAuth = "";
    let receivedBody: Record<string, unknown> | null = null;
    const server = createServer((req, res) => {
      receivedAuth = req.headers.authorization ?? "";
      let body = "";
      req.on("data", (c) => {
        body += String(c);
      });
      req.on("end", () => {
        receivedBody = JSON.parse(body) as Record<string, unknown>;
        res.writeHead(201, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            ok: true,
            projectId: "proj-123",
            email: "team@example.com",
          }),
        );
      });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const addr = server.address();
    const port = typeof addr === "object" && addr ? addr.port : 0;
    const endpoint = `http://127.0.0.1:${port}`;

    try {
      const codePayload = Buffer.from(
        JSON.stringify({
          access_token: "sb_manual_code_token_abcd1234",
          email: "team@example.com",
          endpoint,
        }),
        "utf8",
      ).toString("base64url");

      const loginIo = scriptedIo({
        cwd: root,
        env: { ANVILMARK_CONFIG_HOME: configHome },
      });
      const loginExit = await cli(
        ["login", "--code", `am_cli_code_${codePayload}`],
        loginIo,
      );
      expect(loginExit).toBe(0);
      expect(loginIo.out()).toContain("team@example.com");

      const syncIo = scriptedIo({
        cwd: root,
        env: { ANVILMARK_CONFIG_HOME: configHome },
      });
      const syncExit = await cli(["sync", "-C", root], syncIo);
      expect(syncExit).toBe(0);
      expect(receivedAuth).toBe("Bearer sb_manual_code_token_abcd1234");
      expect(receivedBody).toBeTruthy();
      expect(receivedBody?.schemaVersion).toBe("anvilmark.cloud-outcomes.v1");
      const totals = receivedBody?.usageTotals as Record<string, unknown>;
      expect(totals.totalRuns).toBe(1);
      expect(totals.totalInputTokens).toBe(1200);
      expect(totals.totalOutputTokens).toBe(340);
      expect(totals.totalObservedUsd).toBe(0);
      expect(syncIo.out()).toContain("1,540");
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});

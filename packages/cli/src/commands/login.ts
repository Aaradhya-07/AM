import { spawn } from "node:child_process";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { mkdir, readFile, realpath, rm, writeFile } from "node:fs/promises";
import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import { hostname } from "node:os";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";

import type { ExitCode } from "../io.js";
import { EXIT } from "../io.js";
import { lines } from "../render.js";
import { findProjectRoot } from "../store.js";
import type { CommandContext, OptionSpec } from "./common.js";
import {
  UsageError,
  flag,
  numberOption,
  parse,
  stringOption,
} from "./common.js";

export const CREDENTIALS_FORMAT = "anvilmark-credentials/0.1";
export const DEFAULT_ENDPOINT = "https://anvilmark-65-20-83-187.sslip.io";
const CALLBACK_BODY_LIMIT = 64 * 1024;
const DEFAULT_LOGIN_TIMEOUT_MS = 180_000;

export interface StoredCredentials {
  readonly format: string;
  readonly endpoint: string;
  readonly token: string;
  readonly refresh_token?: string;
  readonly expires_at?: number;
  readonly email?: string;
  readonly user_id?: string;
  readonly logged_in_at: string;
}

export interface BrowserCallbackPayload {
  readonly state: string;
  readonly access_token: string;
  readonly refresh_token?: string;
  readonly expires_at?: number;
  readonly email?: string;
  readonly user_id?: string;
}

export function credentialsPath(
  env: Readonly<Record<string, string | undefined>>,
  homedir: string,
): string {
  const explicit = env.ANVILMARK_CONFIG_HOME;
  if (explicit !== undefined && explicit !== "") {
    return join(resolve(explicit), "credentials.json");
  }
  const xdg = env.XDG_CONFIG_HOME;
  const base =
    xdg !== undefined && xdg !== "" && isAbsolute(xdg)
      ? xdg
      : join(homedir, ".config");
  return join(base, "anvilmark", "credentials.json");
}

async function canonical(path: string): Promise<string> {
  try {
    return await realpath(path);
  } catch {
    const parent = dirname(path);
    return parent === path
      ? path
      : join(await canonical(parent), relative(parent, path));
  }
}

async function isInside(child: string, parent: string): Promise<boolean> {
  const rel = relative(await canonical(parent), await canonical(child));
  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
}

export async function saveCredentials(
  path: string,
  creds: StoredCredentials,
): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, JSON.stringify(creds, null, 2) + "\n", {
    encoding: "utf8",
    mode: 0o600,
  });
}

export async function loadCredentials(
  env: Readonly<Record<string, string | undefined>>,
  homedir: string,
  projectRoot: string | null,
): Promise<StoredCredentials | null> {
  const path = credentialsPath(env, homedir);
  if (projectRoot !== null && (await isInside(path, projectRoot))) {
    return null;
  }
  try {
    const text = await readFile(path, "utf8");
    const doc = JSON.parse(text);
    if (
      doc &&
      typeof doc === "object" &&
      doc.format === CREDENTIALS_FORMAT &&
      typeof doc.token === "string" &&
      typeof doc.endpoint === "string"
    ) {
      return doc as StoredCredentials;
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Resolves an active CLI bearer token and endpoint, refreshing the Supabase
 * session automatically via `/api/auth/cli/refresh` if `refresh_token` is present
 * and `expires_at` is within 60 seconds.
 */
export async function resolveAuthenticatedSession(options: {
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly homedir: string;
  readonly projectRoot: string | null;
  readonly explicitToken?: string | undefined;
  readonly explicitEndpoint?: string | undefined;
  readonly clock?: () => string;
}): Promise<{
  readonly token: string;
  readonly endpoint: string;
  readonly email?: string;
} | null> {
  const creds = await loadCredentials(
    options.env,
    options.homedir,
    options.projectRoot,
  );
  const rawEndpoint =
    options.explicitEndpoint ||
    options.env.ANVILMARK_API_URL ||
    creds?.endpoint ||
    DEFAULT_ENDPOINT;
  const endpoint = rawEndpoint.replace(/\/+$/, "");

  const explicit = options.explicitToken || options.env.ANVILMARK_API_TOKEN;
  if (explicit && explicit.trim() !== "") {
    return {
      token: explicit.trim(),
      endpoint,
      ...(creds?.email ? { email: creds.email } : {}),
    };
  }

  if (!creds || !creds.token) {
    return null;
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (
    creds.refresh_token &&
    typeof creds.expires_at === "number" &&
    creds.expires_at <= nowSec + 60
  ) {
    try {
      const res = await fetch(`${endpoint}/api/auth/cli/refresh`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refresh_token: creds.refresh_token }),
      });
      if (res.ok) {
        const refreshed = (await res.json()) as {
          access_token?: unknown;
          refresh_token?: unknown;
          expires_at?: unknown;
          email?: unknown;
          user_id?: unknown;
        };
        if (
          typeof refreshed.access_token === "string" &&
          refreshed.access_token.trim() !== ""
        ) {
          const updated: StoredCredentials = {
            format: CREDENTIALS_FORMAT,
            endpoint,
            token: refreshed.access_token.trim(),
            ...(typeof refreshed.refresh_token === "string"
              ? { refresh_token: refreshed.refresh_token }
              : creds.refresh_token
                ? { refresh_token: creds.refresh_token }
                : {}),
            ...(typeof refreshed.expires_at === "number"
              ? { expires_at: refreshed.expires_at }
              : {}),
            ...(typeof refreshed.email === "string"
              ? { email: refreshed.email }
              : creds.email
                ? { email: creds.email }
                : {}),
            ...(typeof refreshed.user_id === "string"
              ? { user_id: refreshed.user_id }
              : creds.user_id
                ? { user_id: creds.user_id }
                : {}),
            logged_in_at: options.clock ? options.clock() : creds.logged_in_at,
          };
          const credPath = credentialsPath(options.env, options.homedir);
          if (
            options.projectRoot === null ||
            !(await isInside(credPath, options.projectRoot))
          ) {
            await saveCredentials(credPath, updated);
          }
          return {
            token: updated.token,
            endpoint,
            ...(updated.email ? { email: updated.email } : {}),
          };
        }
      }
    } catch {
      // Fall back to stored token if refresh endpoint is temporarily unreachable.
    }
  }

  return {
    token: creds.token,
    endpoint,
    ...(creds.email ? { email: creds.email } : {}),
  };
}

export function decodeManualAuthCode(code: string): {
  readonly access_token: string;
  readonly refresh_token?: string;
  readonly expires_at?: number;
  readonly email?: string;
  readonly user_id?: string;
  readonly endpoint?: string;
} {
  const trimmed = code.trim().replace(/^am_cli_code_/, "");
  const json = Buffer.from(trimmed, "base64url").toString("utf8");
  const parsed = JSON.parse(json) as Record<string, unknown>;
  if (
    typeof parsed.access_token !== "string" ||
    parsed.access_token.trim() === ""
  ) {
    throw new Error("Invalid CLI authorization code");
  }
  return {
    access_token: parsed.access_token.trim(),
    ...(typeof parsed.refresh_token === "string" &&
    parsed.refresh_token.trim() !== ""
      ? { refresh_token: parsed.refresh_token.trim() }
      : {}),
    ...(typeof parsed.expires_at === "number" &&
    Number.isFinite(parsed.expires_at)
      ? { expires_at: parsed.expires_at }
      : {}),
    ...(typeof parsed.email === "string" && parsed.email.trim() !== ""
      ? { email: parsed.email.trim() }
      : {}),
    ...(typeof parsed.user_id === "string" && parsed.user_id.trim() !== ""
      ? { user_id: parsed.user_id.trim() }
      : {}),
    ...(typeof parsed.endpoint === "string" && parsed.endpoint.trim() !== ""
      ? { endpoint: parsed.endpoint.trim() }
      : {}),
  };
}

function tryOpenBrowser(url: string): void {
  try {
    const platform = process.platform;
    const cmd =
      platform === "darwin"
        ? "open"
        : platform === "win32"
          ? "cmd"
          : "xdg-open";
    const args =
      platform === "win32" ? ["/c", "start", "", url] : [url];
    const child = spawn(cmd, args, {
      detached: true,
      stdio: "ignore",
    });
    child.on("error", () => {
      // Headless environments without xdg-open can still click the printed URL.
    });
    child.unref();
  } catch {
    // Ignore browser launch errors in headless environments.
  }
}

function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolveBody, rejectBody) => {
    let bytes = 0;
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => {
      bytes += chunk.length;
      if (bytes > CALLBACK_BODY_LIMIT) {
        chunks.length = 0;
        rejectBody(new Error("Callback payload too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.once("error", rejectBody);
    req.once("end", () => {
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        if (!parsed || typeof parsed !== "object") {
          rejectBody(new Error("Expected JSON object"));
          return;
        }
        resolveBody(parsed as Record<string, unknown>);
      } catch (err) {
        rejectBody(err);
      }
    });
  });
}

async function runBrowserLoopbackLogin(options: {
  readonly endpoint: string;
  readonly openBrowser: boolean;
  readonly timeoutMs: number;
  readonly signal: AbortSignal;
  readonly onReady: (info: { authUrl: string; port: number }) => void;
}): Promise<BrowserCallbackPayload> {
  const allowedOrigin = new URL(options.endpoint).origin;
  const stateBytes = randomBytes(24);
  const expectedState = stateBytes.toString("hex");
  const machineName = hostname() || "local-cli";

  return new Promise<BrowserCallbackPayload>((resolveLogin, rejectLogin) => {
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const cleanupServer = () => {
      if (timer) clearTimeout(timer);
      options.signal.removeEventListener("abort", onAbort);
      try {
        server.close();
      } catch {
        // Ignore close errors.
      }
    };

    const finishOk = (payload: BrowserCallbackPayload) => {
      if (settled) return;
      settled = true;
      cleanupServer();
      resolveLogin(payload);
    };

    const finishErr = (err: Error) => {
      if (settled) return;
      settled = true;
      cleanupServer();
      rejectLogin(err);
    };

    const onAbort = () => {
      finishErr(new Error("Login cancelled."));
    };

    const setCors = (req: IncomingMessage, res: ServerResponse) => {
      const reqOrigin = req.headers.origin;
      res.setHeader("Vary", "Origin");
      if (reqOrigin === allowedOrigin) {
        res.setHeader("Access-Control-Allow-Origin", allowedOrigin);
      }
      res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type");
      if (req.headers["access-control-request-private-network"] === "true") {
        res.setHeader("Access-Control-Allow-Private-Network", "true");
      }
      res.setHeader("Cache-Control", "no-store");
    };

    const server = createServer((req, res) => {
      setCors(req, res);
      const url = new URL(req.url ?? "/", "http://127.0.0.1");

      if (req.method === "OPTIONS" && url.pathname === "/callback") {
        res.writeHead(204).end();
        return;
      }

      if (req.method === "POST" && url.pathname === "/callback") {
        const reqOrigin = req.headers.origin;
        if (reqOrigin !== undefined && reqOrigin !== allowedOrigin) {
          res.writeHead(403, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "Origin not permitted." }));
          return;
        }
        void readJsonBody(req)
          .then((body) => {
            const receivedState =
              typeof body.state === "string" ? body.state : "";
            const stateMatches =
              /^[a-f0-9]{48}$/.test(receivedState) &&
              timingSafeEqual(
                Buffer.from(receivedState, "hex"),
                stateBytes,
              );
            if (!stateMatches) {
              res.writeHead(403, { "Content-Type": "application/json" });
              res.end(JSON.stringify({ error: "State mismatch." }));
              return;
            }
            const accessToken =
              typeof body.access_token === "string"
                ? body.access_token.trim()
                : "";
            if (!accessToken) {
              res.writeHead(400, { "Content-Type": "application/json" });
              res.end(JSON.stringify({ error: "Missing access_token." }));
              return;
            }
            res.writeHead(200, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ ok: true }));
            finishOk({
              state: receivedState,
              access_token: accessToken,
              ...(typeof body.refresh_token === "string" &&
              body.refresh_token.trim() !== ""
                ? { refresh_token: body.refresh_token.trim() }
                : {}),
              ...(typeof body.expires_at === "number" &&
              Number.isFinite(body.expires_at)
                ? { expires_at: body.expires_at }
                : {}),
              ...(typeof body.email === "string" && body.email.trim() !== ""
                ? { email: body.email.trim() }
                : {}),
              ...(typeof body.user_id === "string" && body.user_id.trim() !== ""
                ? { user_id: body.user_id.trim() }
                : {}),
            });
          })
          .catch(() => {
            if (!res.headersSent) {
              res.writeHead(400, { "Content-Type": "application/json" });
              res.end(JSON.stringify({ error: "Invalid JSON payload." }));
            }
          });
        return;
      }

      res.writeHead(404, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Not found" }));
    });

    server.once("error", (err) => finishErr(err));
    options.signal.addEventListener("abort", onAbort, { once: true });

    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      if (!addr || typeof addr === "string") {
        finishErr(new Error("Could not bind loopback callback port."));
        return;
      }
      const authUrl = `${options.endpoint}/cli-auth?port=${addr.port}&state=${expectedState}&machine=${encodeURIComponent(machineName)}`;
      options.onReady({ authUrl, port: addr.port });
      if (options.openBrowser) {
        tryOpenBrowser(authUrl);
      }
      timer = setTimeout(() => {
        finishErr(
          new Error(
            "Timed out waiting for browser authorization. Re-run `anvilmark login` or paste a one-time code with `anvilmark login --code <CODE>`.",
          ),
        );
      }, options.timeoutMs);
    });
  });
}

export const LOGIN_USAGE = `Usage:
  anvilmark login [--endpoint URL] [--browser] [--no-open]
  anvilmark login --code CODE [--endpoint URL]
  anvilmark login --token TOKEN [--endpoint URL]
  anvilmark login --logout
  anvilmark login --whoami

Authenticates the local machine with your ANVILMARK Google / Web account:
  (default)       opens your browser to authorize this CLI / MCP session (like Claude Code / Codex)
  --code CODE     complete login on a remote/SSH machine using a one-time code copied from /cli-auth
  --token TOKEN   authenticate non-interactively with an explicit token
  --endpoint URL  web console endpoint (default: ${DEFAULT_ENDPOINT})
  --browser       force browser loopback OAuth flow even in non-TTY shells
  --no-open       print the authorization URL without launching a browser window
  --logout        remove local credentials
  --whoami        display current authenticated account & endpoint

Stored outside project in ~/.config/anvilmark/credentials.json (mode 0600). Never stored inside repositories.`;

const LOGIN_OPTIONS: OptionSpec = {
  token: { type: "string" },
  code: { type: "string" },
  endpoint: { type: "string" },
  browser: { type: "boolean" },
  "no-open": { type: "boolean" },
  "timeout-ms": { type: "string" },
  logout: { type: "boolean" },
  whoami: { type: "boolean" },
};

export async function loginCommand(
  ctx: CommandContext,
  sub?: string,
): Promise<ExitCode> {
  const parsed = parse(ctx.args, LOGIN_OPTIONS, LOGIN_USAGE);
  if (flag(parsed, "help") || sub === "help") {
    ctx.io.stdout(`${LOGIN_USAGE}\n`);
    return EXIT.ok;
  }

  const root = await findProjectRoot(ctx.io.cwd);
  const path = credentialsPath(ctx.io.env, ctx.io.homedir);

  if (root !== null && (await isInside(path, root))) {
    ctx.io.stderr(
      `error: credentials path ${path} is inside the project; credentials must live outside repositories.\n`,
    );
    return EXIT.failed;
  }

  const isLogout = flag(parsed, "logout") || sub === "logout";
  const isWhoami = flag(parsed, "whoami") || sub === "whoami";

  if (isLogout) {
    try {
      await rm(path, { force: true });
      ctx.io.stdout(
        lines("Logged out from ANVILMARK console.", `Removed ${path}`),
      );
      return EXIT.ok;
    } catch (err) {
      ctx.io.stderr(`Failed to remove credentials: ${String(err)}\n`);
      return EXIT.failed;
    }
  }

  if (isWhoami) {
    const creds = await loadCredentials(ctx.io.env, ctx.io.homedir, root);
    if (!creds) {
      ctx.io.stdout(
        "Not logged in to ANVILMARK console.\nRun: anvilmark login\n",
      );
      return EXIT.ok;
    }
    const masked =
      creds.token.length > 8
        ? `${creds.token.slice(0, 6)}...${creds.token.slice(-4)}`
        : "******";
    ctx.io.stdout(
      lines(
        "ANVILMARK Authentication Status:",
        ...(creds.email ? [`  Account:      ${creds.email}`] : []),
        `  Endpoint:     ${creds.endpoint}`,
        `  Token:        ${masked}`,
        `  Logged in:    ${creds.logged_in_at}`,
        `  File:         ${path}`,
      ),
    );
    return EXIT.ok;
  }

  const rawEndpoint =
    stringOption(parsed, "endpoint") ||
    ctx.io.env.ANVILMARK_API_URL ||
    DEFAULT_ENDPOINT;
  let endpoint = rawEndpoint.replace(/\/+$/, "");
  try {
    const validatedUrl = new URL(endpoint);
    if (!["http:", "https:"].includes(validatedUrl.protocol)) {
      throw new UsageError("endpoint must use http:// or https://", LOGIN_USAGE);
    }
  } catch (err) {
    if (err instanceof UsageError) throw err;
    throw new UsageError(`invalid --endpoint URL: ${endpoint}`, LOGIN_USAGE);
  }

  const manualCode = stringOption(parsed, "code");
  if (manualCode) {
    let decoded;
    try {
      decoded = decodeManualAuthCode(manualCode);
    } catch {
      ctx.io.stderr("error: invalid one-time authorization code.\n");
      return EXIT.failed;
    }
    if (decoded.endpoint) {
      endpoint = decoded.endpoint.replace(/\/+$/, "");
    }
    const creds: StoredCredentials = {
      format: CREDENTIALS_FORMAT,
      endpoint,
      token: decoded.access_token,
      ...(decoded.refresh_token ? { refresh_token: decoded.refresh_token } : {}),
      ...(decoded.expires_at !== undefined
        ? { expires_at: decoded.expires_at }
        : {}),
      ...(decoded.email ? { email: decoded.email } : {}),
      ...(decoded.user_id ? { user_id: decoded.user_id } : {}),
      logged_in_at: ctx.io.clock(),
    };
    await saveCredentials(path, creds);
    const masked =
      creds.token.length > 8
        ? `${creds.token.slice(0, 6)}...${creds.token.slice(-4)}`
        : "******";
    ctx.io.stdout(
      lines(
        "✔ Logged in to ANVILMARK console",
        ...(creds.email ? [`  Account:      ${creds.email}`] : []),
        `  Endpoint:     ${endpoint}`,
        `  Token:        ${masked}`,
        `  Credentials:  ${path}`,
        "",
        "Next steps:",
        "  Run: anvilmark sync             (sync repo usage, cost & empirical outcomes)",
      ),
    );
    return EXIT.ok;
  }

  let token = stringOption(parsed, "token") || ctx.io.env.ANVILMARK_API_TOKEN;
  if (!token && parsed.positionals.length > 0) {
    token = parsed.positionals[0];
  }

  if ((!token || token.trim() === "") && (ctx.io.interactive || flag(parsed, "browser"))) {
    const parsedTimeout = numberOption(parsed, "timeout-ms", LOGIN_USAGE);
    const timeoutMs =
      parsedTimeout !== undefined ? Math.max(500, parsedTimeout) : DEFAULT_LOGIN_TIMEOUT_MS;
    const openBrowser =
      !flag(parsed, "no-open") && ctx.io.env.ANVILMARK_NO_BROWSER !== "1";

    let callbackResult: BrowserCallbackPayload;
    try {
      callbackResult = await runBrowserLoopbackLogin({
        endpoint,
        openBrowser,
        timeoutMs,
        signal: ctx.io.signal,
        onReady: ({ authUrl }) => {
          ctx.io.stdout(
            lines(
              "Opening browser to authenticate your ANVILMARK CLI / MCP session…",
              `  Authorize URL: ${authUrl}`,
              "Waiting for you to click 'Authorize CLI Session' in your browser (Ctrl+C to cancel)…",
            ),
          );
        },
      });
    } catch (err) {
      ctx.io.stderr(
        `error: ${err instanceof Error ? err.message : String(err)}\n`,
      );
      return EXIT.failed;
    }

    const creds: StoredCredentials = {
      format: CREDENTIALS_FORMAT,
      endpoint,
      token: callbackResult.access_token,
      ...(callbackResult.refresh_token
        ? { refresh_token: callbackResult.refresh_token }
        : {}),
      ...(callbackResult.expires_at !== undefined
        ? { expires_at: callbackResult.expires_at }
        : {}),
      ...(callbackResult.email ? { email: callbackResult.email } : {}),
      ...(callbackResult.user_id ? { user_id: callbackResult.user_id } : {}),
      logged_in_at: ctx.io.clock(),
    };
    await saveCredentials(path, creds);
    const masked =
      creds.token.length > 8
        ? `${creds.token.slice(0, 6)}...${creds.token.slice(-4)}`
        : "******";

    ctx.io.stdout(
      lines(
        "",
        "✔ Logged in to ANVILMARK console",
        ...(creds.email ? [`  Account:      ${creds.email}`] : []),
        `  Endpoint:     ${endpoint}`,
        `  Token:        ${masked}`,
        `  Credentials:  ${path}`,
        "",
        "Next steps:",
        "  Run: anvilmark sync             (sync repo usage, cost & empirical outcomes)",
        "  Run: anvilmark push             (transmit contract conformance hash)",
      ),
    );
    return EXIT.ok;
  }

  if (!token || token.trim() === "") {
    throw new UsageError("missing --token argument", LOGIN_USAGE);
  }

  const creds: StoredCredentials = {
    format: CREDENTIALS_FORMAT,
    endpoint,
    token: token.trim(),
    logged_in_at: ctx.io.clock(),
  };

  await saveCredentials(path, creds);

  const masked =
    token.length > 8 ? `${token.slice(0, 6)}...${token.slice(-4)}` : "******";

  ctx.io.stdout(
    lines(
      "✔ Logged in to ANVILMARK console",
      `  Endpoint:     ${endpoint}`,
      `  Token:        ${masked}`,
      `  Credentials:  ${path}`,
      "",
      "Next steps:",
      "  Run: anvilmark sync             (sync repo usage, cost & empirical outcomes)",
      "  Run: anvilmark check            (evaluate local boundaries)",
      "  Run: anvilmark push             (transmit telemetry to console)",
    ),
  );

  return EXIT.ok;
}

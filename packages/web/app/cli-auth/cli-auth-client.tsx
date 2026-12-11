"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { createClient } from "../../lib/supabase/client";
import { useAuth } from "../components/auth-provider";
import { GoogleGlyph } from "../components/google-glyph";
import styles from "./cli-auth.module.css";

function toBase64Url(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function CliAuthClient({
  port,
  state,
  machine,
}: {
  port: number | null;
  state: string | null;
  machine: string | null;
}) {
  const { user, loading, isConfigured, signInWithProvider } = useAuth();
  const [status, setStatus] = useState<
    "idle" | "authorizing" | "authorized" | "manual_ready" | "error"
  >("idle");
  const [error, setError] = useState<string | null>(null);
  const [manualCommand, setManualCommand] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [googlePending, setGooglePending] = useState(false);

  const hasLoopbackTarget = Boolean(
    port !== null &&
      port >= 1024 &&
      port <= 65535 &&
      state &&
      /^[a-f0-9]{48}$/.test(state),
  );

  const returnPath = useMemo(() => {
    const params = new URLSearchParams();
    if (port !== null) params.set("port", String(port));
    if (state) params.set("state", state);
    if (machine) params.set("machine", machine);
    const qs = params.toString();
    return qs ? `/cli-auth?${qs}` : "/cli-auth";
  }, [port, state, machine]);

  async function handleGoogleSignIn() {
    setGooglePending(true);
    setError(null);
    try {
      await signInWithProvider("google", returnPath);
    } catch {
      setError("Google sign-in could not start. Try again.");
      setGooglePending(false);
    }
  }

  async function handleAuthorize() {
    setError(null);
    setStatus("authorizing");
    const supabase = createClient();
    if (!supabase || !user) {
      setError("No active browser session found. Please sign in again.");
      setStatus("error");
      return;
    }

    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session?.access_token) {
        setError("Session token unavailable. Sign out and sign back in.");
        setStatus("error");
        return;
      }

      const origin =
        typeof window !== "undefined" ? window.location.origin : "";
      const codePayload = toBase64Url(
        JSON.stringify({
          access_token: session.access_token,
          refresh_token: session.refresh_token,
          expires_at: session.expires_at,
          email: user.email,
          user_id: user.id,
          endpoint: origin,
        }),
      );
      const cliCmd = `npx anvilmark login --code am_cli_code_${codePayload}`;
      setManualCommand(cliCmd);

      if (hasLoopbackTarget && port !== null && state !== null) {
        const callbackUrl = `http://127.0.0.1:${port}/callback`;
        const res = await fetch(callbackUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            state,
            access_token: session.access_token,
            refresh_token: session.refresh_token,
            expires_at: session.expires_at,
            email: user.email,
            user_id: user.id,
          }),
        });
        if (!res.ok) {
          throw new Error(
            "Local CLI callback rejected the handoff. Use the one-time command below.",
          );
        }
        setStatus("authorized");
      } else {
        setStatus("manual_ready");
      }
    } catch {
      // Even if browser shields block 127.0.0.1 fetch or user is on remote SSH,
      // manualCommand is already generated so they can finish in 1 click!
      setStatus("manual_ready");
      if (hasLoopbackTarget) {
        setError(
          "Could not reach 127.0.0.1 directly (remote SSH or browser shield). Copy the one-time login command below into your terminal.",
        );
      }
    }
  }

  async function copyCommand() {
    if (!manualCommand) return;
    try {
      await navigator.clipboard.writeText(manualCommand);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2400);
    } catch {
      // Ignore clipboard permission failure.
    }
  }

  return (
    <main id="main" className={styles.main}>
      <section className={styles.card} aria-labelledby="cli-auth-title">
        <span className={styles.eyebrow}>CLI &amp; MCP Session Link</span>

        {!user ? (
          <>
            <h1 id="cli-auth-title">Sign in to link your CLI</h1>
            <p className={styles.intro}>
              Sign in with the same Google account you use on AnvilMark Web to
              authenticate{" "}
              <strong>{machine ? `"${machine}"` : "your local terminal"}</strong>.
            </p>
            <div className={styles.actions}>
              <button
                type="button"
                className={styles.google}
                disabled={loading || !isConfigured || googlePending}
                onClick={() => void handleGoogleSignIn()}
              >
                <GoogleGlyph />
                {googlePending
                  ? "Opening Google…"
                  : "Continue with Google"}
              </button>
              <Link
                href={`/login`}
                className={styles.secondary}
              >
                Sign in with email instead
              </Link>
            </div>
            {!isConfigured && (
              <p className={styles.error} role="status">
                Supabase authentication is not configured on this instance. You
                can still use 100% local mode (<code>anvilmark bridge</code>).
              </p>
            )}
            {error && (
              <p className={styles.error} role="alert">
                {error}
              </p>
            )}
          </>
        ) : status === "authorized" ? (
          <>
            <h1 id="cli-auth-title">CLI session authorized</h1>
            <p className={styles.intro}>
              Your local AnvilMark CLI &amp; MCP tools are now linked to{" "}
              <strong>{user.email}</strong>.
            </p>
            <div className={styles.successBanner} role="status">
              <strong>✔ Handshake complete.</strong> Return to your terminal and
              run <code>anvilmark sync</code> to sync metadata-only model
              win-rates, token counts, cost, and verification verdicts.
            </div>
            <div className={styles.actions}>
              <Link href="/beta" className={styles.submit}>
                Open /beta Studio ↗
              </Link>
              <Link href="/workspace" className={styles.secondary}>
                View Your Records ↗
              </Link>
            </div>
          </>
        ) : (
          <>
            <h1 id="cli-auth-title">Authorize AnvilMark CLI?</h1>
            <p className={styles.intro}>
              Confirm that you want to link this local CLI / MCP session to your
              AnvilMark account.
            </p>

            <div className={styles.metaBox}>
              <div className={styles.metaRow}>
                <span>Signed-in account</span>
                <strong>{user.email}</strong>
              </div>
              <div className={styles.metaRow}>
                <span>Device / terminal</span>
                <code>{machine || "local-cli"}</code>
              </div>
              <div className={styles.metaRow}>
                <span>Handoff mode</span>
                <code>
                  {hasLoopbackTarget
                    ? `127.0.0.1:${port}`
                    : "One-time CLI login code"}
                </code>
              </div>
            </div>

            <ul className={styles.scopeList}>
              <li className={styles.scopeAllow}>
                ✓ Sync metadata-only model win-rates, token counts, actual USD
                cost &amp; rework ratios
              </li>
              <li className={styles.scopeAllow}>
                ✓ Sync deterministic slice contract &amp; architecture drift
                verdicts
              </li>
              <li className={styles.scopeDeny}>
                ✗ Zero source code, file diffs, prompts, or secrets are ever
                uploaded
              </li>
            </ul>

            <div className={styles.actions}>
              <button
                type="button"
                className={styles.submit}
                disabled={status === "authorizing"}
                onClick={() => void handleAuthorize()}
              >
                {status === "authorizing"
                  ? "Authorizing session…"
                  : hasLoopbackTarget
                    ? "Authorize CLI Session"
                    : "Generate One-Time CLI Login Command"}
              </button>
              <Link href="/beta" className={styles.secondary}>
                Cancel &amp; use local-only mode
              </Link>
            </div>

            {manualCommand && (
              <div className={styles.codeBox}>
                <small>
                  {hasLoopbackTarget
                    ? "Remote SSH / manual fallback command:"
                    : "Run this one-time command in your terminal:"}
                </small>
                <div className={styles.codeRow}>
                  <code>{manualCommand}</code>
                  <button
                    type="button"
                    className={styles.copyBtn}
                    onClick={() => void copyCommand()}
                  >
                    {copied ? "Copied ✓" : "Copy"}
                  </button>
                </div>
              </div>
            )}

            {error && (
              <p className={styles.error} role="alert">
                {error}
              </p>
            )}
          </>
        )}
      </section>
    </main>
  );
}

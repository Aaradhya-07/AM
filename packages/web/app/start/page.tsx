import type { Metadata } from "next";
import Link from "next/link";
import { SessionSurface } from "../components/session-surface";
import { SiteFooter } from "../components/site-footer";
import { CopyCommand } from "../components/alpha-interactions";
import { GITHUB_URL } from "../components/circuitry";
import styles from "./start.module.css";

export const metadata: Metadata = {
  title: "Work locally",
  description:
    "Run AnvilMark entirely on your machine: pair the Live Loopback Bridge, back-test coding models on your Git history, connect MCP & IDE agents, and verify slice contracts without uploading source code.",
};

const setup = `git clone ${GITHUB_URL}.git
cd AM
node scripts/setup.mjs
export ANVILMARK_CHECKOUT="$PWD"
anvilmark() { node "$ANVILMARK_CHECKOUT/packages/cli/bin/anvilmark.mjs" "$@"; }`;

const landscapeCmd = `cd /path/to/your/repository
anvilmark development landscape --goal "Describe the change you want to make"
anvilmark export-context --out repo-context.json`;

const bridgeCmd = `cd /path/to/your/repository
anvilmark bridge --port 4317 --token-file`;

const calibrateCmd = `# Preview self-contained historical commits without invoking models
anvilmark calibrate-repo --dry-run --limit 5

# Replay commits in isolated /tmp Git worktrees against local or LAN models
anvilmark calibrate-repo \\
  --endpoint http://127.0.0.1:8080/v1/chat/completions \\
  --models qwen3-coder-30b-a3b,gemma-4-12b,qwen3.5-9b \\
  --limit 4 --no-checks

# Also attribute merged AnvilMark-Slice Git trailers into your win-rate ledger
anvilmark outcomes --sync-git --write`;

const mcpConnectCmd = `# Write marked plan & contract rules to CLAUDE.md, AGENTS.md, and .cursor/rules
anvilmark connect --targets claude,codex,cursor

# Or launch the local AnvilMark MCP server (with inline Drift Radar Cockpit UI)
node "$ANVILMARK_CHECKOUT/packages/mcp/bin/anvilmark-project-mcp.mjs" \\
  --project-dir "$PWD" \\
  --slice-execution \\
  --local-studio`;

const executeCmd = `anvilmark development --help
anvilmark next
anvilmark verify-slice --slice <slice-id>
anvilmark hooks install`;

const localCapabilities = [
  {
    tag: "Loopback 127.0.0.1",
    title: "Zero-Copy Live Bridge",
    body: "Pair the Studio UI over authenticated HTTP loopback for instant repo context, 1-click plan apply, live SSE slice checks, and real-time Drift Radar.",
  },
  {
    tag: "Empirical Bayes",
    title: "Git History Back-Testing",
    body: "Replay historical commits in disposable Git worktrees to measure first-pass acceptance and line-level rework per package before spending tokens.",
  },
  {
    tag: "MCP + Cockpit UI",
    title: "Browserless Agent Control",
    body: "Use prepare_planning_context, lock_execution_plan, calibrate_repository, and the interactive Cockpit directly inside Antigravity, Codex, Claude Code, or Cursor.",
  },
  {
    tag: "OSS + Vision",
    title: "Self-Hosted GPU Ready",
    body: "Route bounded slices or multimodal wireframe intake to local llama.cpp / vLLM servers (Qwen3-Coder-30B, Qwen3.5-9B, Gemma-4-12B + mmproj) at $0 API cost.",
  },
] as const;

const sampleOutcomes = [
  {
    model: "claude-sonnet-5-5",
    scope: "packages/web · frontend",
    pass: "92% first-pass",
    detail: "8% rework · 12 runs",
  },
  {
    model: "qwen3-coder-30b-a3b",
    scope: "packages/cli · backend",
    pass: "86% first-pass",
    detail: "14% rework · 7 runs · $0 local",
  },
  {
    model: "gpt-6.1-sol",
    scope: "packages/mcp · architecture",
    pass: "89% first-pass",
    detail: "11% rework · 9 runs",
  },
  {
    model: "qwen3.5-9b",
    scope: "packages/web · tests",
    pass: "100% first-pass",
    detail: "19% rework · 5 runs · $0 local",
  },
] as const;

export default function StartPage() {
  return (
    <SessionSurface>
      <a href="#main" className="alpha-skip">
        Skip to content
      </a>
      <main tabIndex={-1} id="main" className="alpha-shell alpha-guide">
        <div className="alpha-page-heading">
          <p className="alpha-label">WORK LOCALLY / CONTROL PLANE &amp; CLI</p>
          <h1>
            A little setup.
            <br />
            <em>A repo-aware control plane.</em>
          </h1>
          <p>
            Bring your Git repository and the coding agents you already pay for—or
            your own GPU server. Calibrate which models actually win on your
            packages, enforce file-scope slice contracts, and verify drift without
            your source code ever leaving your machine.
          </p>
          <div className={styles.heroActions}>
            <Link href="/beta" className="alpha-button alpha-button-small">
              Open the planner <span aria-hidden="true">↗</span>
            </Link>
            <Link href="/models" className="alpha-text-link">
              Explore routed models ↗
            </Link>
          </div>
          <span className="alpha-label">
            NODE.JS 24+ · PNPM 11.16.0 · GIT WORKTREES · BASH OR ZSH
          </span>

          <div
            className={styles.capabilityGrid}
            aria-label="Local control plane capabilities"
          >
            {localCapabilities.map((item) => (
              <div key={item.title} className={styles.capabilityCard}>
                <span className={styles.capabilityTag}>{item.tag}</span>
                <strong>{item.title}</strong>
                <p>{item.body}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="alpha-guide-layout">
          <aside className={styles.stickyAside}>
            <p className="alpha-label">ON THIS PAGE</p>
            <a href="#install">01 / Get the tools</a>
            <a href="#landscape">02 / Understand your repo</a>
            <a href="#bridge">03 / Connect Live Bridge</a>
            <a href="#calibrate">04 / Calibrate on Git history</a>
            <a href="#mcp">05 / Connect MCP &amp; IDEs</a>
            <a href="#decision">06 / Execute &amp; gate slices</a>
            <a href="#record">07 / Read your runs</a>
            <p>
              No account required.
              <br />
              Source files never upload; pairing stays strictly on{" "}
              <code>127.0.0.1</code>.
            </p>
          </aside>

          <div>
            <section id="install">
              <span className="alpha-label">01 / GET THE TOOLS</span>
              <h2>Start from the source.</h2>
              <p>
                Build the workspace once from a local checkout and define the{" "}
                <code>anvilmark</code> shell helper so you can invoke the CLI
                inside any Git repository on your machine.
              </p>
              <CopyCommand command={setup} />
              <a
                className="alpha-text-link"
                href={`${GITHUB_URL}/blob/main/QUICKSTART.md`}
              >
                Full setup guide ↗
              </a>
            </section>

            <section id="landscape">
              <span className="alpha-label">02 / UNDERSTAND YOUR REPO</span>
              <h2>Inspect structure without leaking secrets.</h2>
              <p>
                Scan your repository’s languages, frameworks, check scripts, ADRs,
                and tracked file paths. Sensitive paths (<code>.env*</code>, keys,
                certificates) are deterministically excluded before any snapshot is
                written.
              </p>
              <CopyCommand command={landscapeCmd} />
              <p className="alpha-note">
                This inspects local repository facts only—never raw source bodies
                or credentials. Missing coding-agent history stays unattributed.
              </p>
            </section>

            <section id="bridge">
              <span className="alpha-label">03 / LIVE LOOPBACK BRIDGE</span>
              <h2>Pair the Studio over 127.0.0.1 in one click.</h2>
              <p>
                Instead of manually exporting and importing JSON files, start the
                authenticated loopback daemon. Paste the ephemeral 256-bit pairing
                token into the <strong>Repo → Bridge · Live</strong> popover in{" "}
                <Link href="/beta" className="alpha-text-link">
                  /beta
                </Link>{" "}
                for live two-way sync.
              </p>
              <CopyCommand command={bridgeCmd} />
              <div className={styles.bridgeRoutes}>
                <div className={styles.bridgeRouteItem}>
                  <code>GET /v1/context &amp; /v1/outcomes</code>
                  <span>
                    Streams structural stack fingerprint and empirical package ×
                    model win-rates directly into the neural slice router.
                  </span>
                </div>
                <div className={styles.bridgeRouteItem}>
                  <code>POST /v1/apply-plan</code>
                  <span>
                    Writes <code>active-plan.json</code>, <code>PLAN.md</code>,{" "}
                    <code>CLAUDE.md</code>, <code>AGENTS.md</code>, and Cursor
                    rules atomically.
                  </span>
                </div>
                <div className={styles.bridgeRouteItem}>
                  <code>POST /v1/verify-slice &amp; /v1/drift</code>
                  <span>
                    Enforces <code>allowedGlobs</code>, blocks{" "}
                    <code>.env*</code> edits, checks trust boundaries, and pushes
                    live SSE badges.
                  </span>
                </div>
                <div className={styles.bridgeRouteItem}>
                  <code>POST /v1/calibrate</code>
                  <span>
                    Triggers historical Git commit back-testing from the Studio UI
                    and broadcasts refreshed win-rates over SSE.
                  </span>
                </div>
              </div>
            </section>

            <section id="calibrate">
              <span className="alpha-label">
                04 / EMPIRICAL REPO CALIBRATION
              </span>
              <h2>Learn which models actually win on your codebase.</h2>
              <p>
                <code>anvilmark calibrate-repo</code> mines clean historical
                commits from your Git log, checks out each parent SHA inside an
                isolated temporary worktree (never touching your working tree),
                replays candidate models under contract jails, and scores
                verification pass rate plus multiset line-Jaccard rework against
                how the commit was actually written.
              </p>
              <CopyCommand command={calibrateCmd} />

              <div
                className={styles.matrixPreview}
                aria-label="Example package by model empirical win-rate ledger"
              >
                <div className={styles.matrixHeader}>
                  <strong>
                    .anvilmark/development/outcomes-summary.json · 3-Level
                    Hierarchical Empirical Bayes
                  </strong>
                  <span className="alpha-label">PACKAGE × MODEL LEDGER</span>
                </div>
                <ul className={styles.matrixRows}>
                  {sampleOutcomes.map((row) => (
                    <li key={`${row.model}-${row.scope}`} className={styles.matrixRow}>
                      <div className={styles.matrixIdentity}>
                        <span className={styles.matrixModel}>{row.model}</span>
                        <span className={styles.matrixScope}>{row.scope}</span>
                      </div>
                      <div className={styles.matrixStats}>
                        <span className={styles.statPass}>{row.pass}</span>
                        <span className={styles.statMuted}>{row.detail}</span>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>

              <p className="alpha-note">
                Recorded outcomes combine with our GPU-trained neural router head (
                <code>23 → 32 → 16 → 1</code> MLP) so future plans automatically
                surface the two highest-utility models for each package and slice
                complexity.
              </p>
            </section>

            <section id="mcp">
              <span className="alpha-label">05 / MCP SERVER &amp; IDE AGENTS</span>
              <h2>Plan and verify inside Antigravity, Codex, Claude &amp; Cursor.</h2>
              <p>
                Prefer staying 100% inside your editor or terminal? Connect the
                local MCP server to give your host agent{" "}
                <code>prepare_planning_context</code>,{" "}
                <code>lock_execution_plan</code> (with dynamic 1–12 vertical DAG
                slicing and 2-option model picks),{" "}
                <code>calibrate_repository</code>, <code>verify_slice</code>, and
                the interactive <strong>AnvilMark Control Cockpit</strong>—using
                zero extra API keys.
              </p>
              <CopyCommand command={mcpConnectCmd} />
            </section>

            <section id="decision">
              <span className="alpha-label">
                06 / MAKE &amp; GATE BOUNDED SLICES
              </span>
              <h2>Right-sized vertical slices. Deterministic gates.</h2>
              <p>
                Inspect the next unblocked DAG wave with{" "}
                <code>anvilmark next</code>, verify file-glob scope and approved
                checks with <code>verify-slice</code>, or install Git pre-commit
                conformance hooks so out-of-scope edits and unapproved dependency
                changes fail closed before commit.
              </p>
              <CopyCommand command={executeCmd} />
              <div className="alpha-guide-links">
                <a
                  href={`${GITHUB_URL}/blob/main/packages/cli/README.md`}
                  className="alpha-text-link"
                >
                  Development CLI guide ↗
                </a>
                <a
                  href={`${GITHUB_URL}/blob/main/docs/vnext/10-node-development-provenance-plan.md`}
                  className="alpha-text-link"
                >
                  How the record works ↗
                </a>
              </div>
              <p className="alpha-note">
                Public benchmarks initialize cold-start priors; empirical
                calibration and verified slice outcomes establish what actually
                works in your repository. Approval and execution stay in your
                terminal.
              </p>
            </section>

            <section id="record">
              <span className="alpha-label">07 / READ YOUR RUNS</span>
              <h2>Inspect run provenance and empirical outcomes.</h2>
              <p>
                Open recorded run artifacts from{" "}
                <code>.anvilmark/development/runs/</code> or{" "}
                <code>outcomes-summary.json</code> in the browser-local
                companion. Files stay in browser memory with zero server
                uploads.
              </p>
              <div className={styles.actionRow}>
                <Link href="/workspace" className="alpha-button">
                  Open your records <span aria-hidden="true">↗</span>
                </Link>
                <Link href="/beta" className="alpha-text-link">
                  Plan a new change ↗
                </Link>
              </div>
              <p className="alpha-note">
                The companion displays recorded fields locally in browser
                memory; authoritative working-tree verification runs via the
                local CLI or loopback bridge.
              </p>
            </section>
          </div>
        </div>
      </main>
      <SiteFooter />
    </SessionSurface>
  );
}

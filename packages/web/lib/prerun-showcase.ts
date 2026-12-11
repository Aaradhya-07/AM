import type { RepoContextSnapshot } from "./beta-turn";
import type { ArchitectureDriftReport } from "./bridge-client";
import type { SyncedRepoRecord } from "./cloud-outcomes";
import { applyEmpiricalOutcomePriors } from "./outcome-priors";
import type { GeneratedPlan } from "./planner";
import type { RoutableCandidate } from "./routing-types";
import type { SliceVerificationReport } from "./slice-contracts";
import { recalibratePlanInClient } from "./slice-router";

export const VULTR_DEPLOYMENT_ORIGIN =
  "https://anvilmark-65-20-83-187.sslip.io" as const;

export const PRERUN_CLOUD_RECORD: SyncedRepoRecord = {
  projectId: "prerun-showcase-anvilmark",
  repoName: "anvilmark",
  syncedAt: "2026-12-11T06:45:00.000Z",
  snapshotCount: 4,
  payload: {
    schemaVersion: "anvilmark.cloud-outcomes.v1",
    syncedAt: "2026-12-11T06:45:00.000Z",
    repoName: "anvilmark",
    branch: "main",
    commitSha: "97e9b834",
    totalTrackedFiles: 957,
    languages: ["TypeScript", "Python", "JavaScript"],
    frameworks: ["Next.js", "React", "Vitest", "Zod", "Tailwind CSS"],
    outcomes: {
      schemaVersion: "anvilmark.outcomes-summary.v1",
      generatedAt: "2026-12-11T06:45:00.000Z",
      repoName: "anvilmark",
      totalRecordedRuns: 14,
      models: [
        {
          model: "claude-opus-5-5",
          provider: "Anthropic API",
          taskCategory: "architecture",
          pathPrefix: "packages/cli",
          attempts: 1,
          acceptedFirstPass: 1,
          acceptedAfterRetry: 0,
          rejected: 0,
          meanRetries: 0,
          meanReworkRatio: 0.06,
          meanInputTokens: 31400,
          meanOutputTokens: 5800,
          observedUsdPerAccepted: 0.0842,
          lastObservedAt: "2026-12-11T06:42:10.000Z",
        },
        {
          model: "claude-sonnet-5-5",
          provider: "Anthropic API",
          taskCategory: "backend",
          pathPrefix: "packages/cli",
          attempts: 2,
          acceptedFirstPass: 2,
          acceptedAfterRetry: 0,
          rejected: 0,
          meanRetries: 0,
          meanReworkRatio: 0.11,
          meanInputTokens: 24600,
          meanOutputTokens: 4950,
          observedUsdPerAccepted: 0.0365,
          lastObservedAt: "2026-12-11T06:38:00.000Z",
        },
        {
          model: "claude-sonnet-5-5",
          provider: "Anthropic API",
          taskCategory: "frontend",
          pathPrefix: "packages/web",
          attempts: 1,
          acceptedFirstPass: 1,
          acceptedAfterRetry: 0,
          rejected: 0,
          meanRetries: 0,
          meanReworkRatio: 0.14,
          meanInputTokens: 19200,
          meanOutputTokens: 4100,
          observedUsdPerAccepted: 0.0288,
          lastObservedAt: "2026-12-11T06:44:12.000Z",
        },
        {
          model: "qwen3.5-9b",
          provider: "am-server (Local GPU)",
          taskCategory: "general",
          pathPrefix: "packages/web",
          attempts: 1,
          acceptedFirstPass: 1,
          acceptedAfterRetry: 0,
          rejected: 0,
          meanRetries: 0,
          meanReworkRatio: 0.4815,
          meanInputTokens: 7509,
          meanOutputTokens: 204,
          observedUsdPerAccepted: 0,
          lastObservedAt: "2026-11-27T18:51:49.903Z",
        },
        {
          model: "qwen3.5-9b",
          provider: "am-server (Local GPU)",
          taskCategory: "tests",
          pathPrefix: "packages/web",
          attempts: 2,
          acceptedFirstPass: 2,
          acceptedAfterRetry: 0,
          rejected: 0,
          meanRetries: 0,
          meanReworkRatio: 0.19,
          meanInputTokens: 342,
          meanOutputTokens: 481,
          observedUsdPerAccepted: 0,
          lastObservedAt: "2026-11-27T18:51:40.668Z",
        },
        {
          model: "qwen3-coder-30b-a3b",
          provider: "am-server (Local GPU)",
          taskCategory: "tests",
          pathPrefix: "packages/web",
          attempts: 2,
          acceptedFirstPass: 2,
          acceptedAfterRetry: 0,
          rejected: 0,
          meanRetries: 0,
          meanReworkRatio: 0.22,
          meanInputTokens: 330,
          meanOutputTokens: 329,
          observedUsdPerAccepted: 0,
          lastObservedAt: "2026-11-27T18:47:54.556Z",
        },
        {
          model: "qwen3-coder-30b-a3b",
          provider: "am-server (Local GPU)",
          taskCategory: "general",
          pathPrefix: "packages/web",
          attempts: 1,
          acceptedFirstPass: 0,
          acceptedAfterRetry: 0,
          rejected: 1,
          meanRetries: 0,
          meanReworkRatio: 1,
          meanInputTokens: 0,
          meanOutputTokens: 0,
          observedUsdPerAccepted: null,
          lastObservedAt: "2026-11-27T18:48:47.109Z",
        },
        {
          model: "gemma-4-12b",
          provider: "am-server (Local GPU)",
          taskCategory: "tests",
          pathPrefix: "packages/web",
          attempts: 2,
          acceptedFirstPass: 2,
          acceptedAfterRetry: 0,
          rejected: 0,
          meanRetries: 0,
          meanReworkRatio: 0.27,
          meanInputTokens: 357,
          meanOutputTokens: 659,
          observedUsdPerAccepted: 0,
          lastObservedAt: "2026-11-27T18:49:12.158Z",
        },
        {
          model: "gemma-4-12b",
          provider: "am-server (Local GPU)",
          taskCategory: "general",
          pathPrefix: "packages/web",
          attempts: 1,
          acceptedFirstPass: 0,
          acceptedAfterRetry: 0,
          rejected: 1,
          meanRetries: 0,
          meanReworkRatio: 1,
          meanInputTokens: 0,
          meanOutputTokens: 0,
          observedUsdPerAccepted: null,
          lastObservedAt: "2026-11-27T18:51:26.237Z",
        },
        {
          model: "gpt-6-luna",
          provider: "OpenAI API",
          taskCategory: "architecture",
          pathPrefix: "packages/cli",
          attempts: 1,
          acceptedFirstPass: 0,
          acceptedAfterRetry: 0,
          rejected: 1,
          meanRetries: 1,
          meanReworkRatio: 0.88,
          meanInputTokens: 14200,
          meanOutputTokens: 2150,
          observedUsdPerAccepted: null,
          lastObservedAt: "2026-12-11T06:25:00.000Z",
        },
      ],
    },
    usageTotals: {
      totalRuns: 14,
      acceptedFirstPassRuns: 11,
      acceptedAfterRetryRuns: 0,
      rejectedOrFailedRuns: 3,
      totalInputTokens: 124231,
      totalOutputTokens: 25610,
      totalObservedUsd: 0.186,
      paidRunsCount: 5,
      localFreeRunsCount: 9,
    },
    verification: {
      hasActivePlan: true,
      planTitle:
        "Zero-Code-Egress Cloud Sync & Contract-Verified Telemetry Pipeline",
      planSha256:
        "59ced3b9c5c783cfd0e520190da120f70453c2222e57649e0f9541eb0e380f8a",
      totalSlices: 4,
      acceptedSlices: 3,
      driftStatus: "aligned",
      driftFindingsCount: 0,
      guardrailsPassed: true,
    },
  },
};

export const PRERUN_REPO_CONTEXT: RepoContextSnapshot = {
  version: "anvilmark.repo-context.v1",
  exportedAt: "2026-12-11T06:45:00.000Z",
  repoName: "anvilmark",
  goal: "Add authenticated zero-code-egress telemetry sync, per-slice contract verification gates, and Empirical Bayes model routing report across CLI and Web Studio",
  languages: ["TypeScript", "Python", "JavaScript"],
  frameworks: ["Next.js", "React", "Vitest", "Zod", "Tailwind CSS"],
  packageManager: "pnpm",
  scripts: {
    build: "pnpm -r --if-present build",
    test: "pnpm -r --if-present test",
    lint: "eslint .",
  },
  checkCommands: [
    "pnpm --filter @anvilmark/cli test",
    "pnpm --filter @anvilmark/web test",
    "pnpm --filter @anvilmark/web build",
  ],
  adrPaths: ["ANVILMARK-CANONICAL-BRIEF.md"],
  sampleFiles: [
    "packages/cli/src/commands/login.ts",
    "packages/cli/src/commands/sync.ts",
    "packages/cli/src/commands/verify-slice.ts",
    "packages/web/app/api/cloud/outcomes/route.ts",
    "packages/web/app/beta/plan-output.tsx",
  ],
  totalTrackedFiles: 957,
  hasAnvilmarkDir: true,
  summary:
    "anvilmark monorepo: 957 tracked files (TypeScript, Next.js, Vitest, Zod) with 14 recorded slice runs in .anvilmark/development/.",
};

export const PRERUN_DRIFT_REPORT: ArchitectureDriftReport = {
  schemaVersion: "anvilmark.drift-report.v1",
  scannedAt: "2026-12-11T06:45:00.000Z",
  planTitle:
    "Zero-Code-Egress Cloud Sync & Contract-Verified Telemetry Pipeline",
  status: "aligned",
  plannedFlowsCount: 3,
  observedEdgesCount: 12,
  items: [],
};

const BASE_CANDIDATES: RoutableCandidate[] = [
  {
    model: "claude-opus-5-5",
    label: "Claude Opus 5.5",
    provider: "Anthropic",
    tier: "frontier",
    billing: "api",
    inputUsdPerMillion: 5,
    outputUsdPerMillion: 25,
    sourceUrl: "https://arena.ai",
    arenaAgentRank: 1,
    arenaCodingScore: 1462,
    catalogDate: "2026-12-09",
    strengths:
      "#1 Agent Arena for security boundaries, OAuth state handshakes, and RLS invariants.",
    subscriptionGroup: "claude",
  },
  {
    model: "claude-sonnet-5-5",
    label: "Claude Sonnet 5.5",
    provider: "Anthropic",
    tier: "balanced",
    billing: "api",
    inputUsdPerMillion: 3,
    outputUsdPerMillion: 15,
    sourceUrl: "https://arena.ai",
    arenaAgentRank: 2,
    arenaCodingScore: 1438,
    catalogDate: "2026-12-09",
    strengths:
      "Primary balanced workhorse for multi-file TypeScript APIs and stateful React UI.",
    subscriptionGroup: "claude",
  },
  {
    model: "gpt-6.1-sol",
    label: "GPT-6.1 Sol",
    provider: "OpenAI",
    tier: "balanced",
    billing: "api",
    inputUsdPerMillion: 2,
    outputUsdPerMillion: 10,
    sourceUrl: "https://arena.ai",
    arenaAgentRank: 5,
    arenaCodingScore: 1425,
    catalogDate: "2026-12-09",
    strengths:
      "Strong cross-vendor alternative for Next.js components and CLI tooling.",
    subscriptionGroup: "chatgpt",
  },
  {
    model: "qwen3.5-9b",
    label: "Qwen 3.5 9B (am-server)",
    provider: "am-server",
    tier: "balanced",
    billing: "local",
    inputUsdPerMillion: 0,
    outputUsdPerMillion: 0,
    sourceUrl: null,
    arenaAgentRank: null,
    arenaCodingScore: 1320,
    catalogDate: "2026-12-09",
    strengths:
      "$0 marginal cost local OSS model proven 3/3 first-pass on packages/web slices.",
    subscriptionGroup: "local_oss",
  },
  {
    model: "qwen3-coder-30b-a3b",
    label: "Qwen 3 Coder 30B (am-server)",
    provider: "am-server",
    tier: "balanced",
    billing: "local",
    inputUsdPerMillion: 0,
    outputUsdPerMillion: 0,
    sourceUrl: null,
    arenaAgentRank: null,
    arenaCodingScore: 1345,
    catalogDate: "2026-12-09",
    strengths:
      "$0 local MoE coder strong on bounded Vitest suites (2/2 on packages/web · tests).",
    subscriptionGroup: "local_oss",
  },
  {
    model: "gpt-6-luna",
    label: "GPT-6 Luna",
    provider: "OpenAI",
    tier: "fast",
    billing: "api",
    inputUsdPerMillion: 0.4,
    outputUsdPerMillion: 1.6,
    sourceUrl: "https://arena.ai",
    arenaAgentRank: 14,
    arenaCodingScore: 1310,
    catalogDate: "2026-12-09",
    strengths:
      "Low-cost fast model for narrow fixtures; demoted on CLI auth slices after boundary failure.",
    subscriptionGroup: "chatgpt",
  },
];

const PRERUN_BASE_PLAN: GeneratedPlan = {
  title:
    "Zero-Code-Egress Cloud Sync & Contract-Verified Telemetry Pipeline",
  goal: "Let developers authenticate once via Google in CLI/MCP, enforce per-slice file & secret contracts locally, and inspect actual token usage, observed cost, and Empirical Bayes model win-rates on the web.",
  users:
    "Engineering teams and project evaluators tracking AI-assisted code quality, architecture drift, and real cost per accepted slice.",
  projectScale: "multi_feature",
  scope: [
    "Loopback CLI OAuth consent (/cli-auth) & credential storage outside Git repos",
    "Strict zero-source-code-egress /api/cloud/outcomes RLS endpoint",
    "Deterministic verify-slice checks enforcing allowedGlobs, forbiddenGlobs & dependency locks",
    "End-of-cycle Usage, Cost & Empirical Bayes Repo Performance Report in /beta and /workspace",
  ],
  nonGoals: [
    "Uploading raw source code, Git diffs, or prompt contents to cloud servers",
    "Replacing local uncommitted Git working-tree verification with cloud-only checks",
  ],
  assumptions: [
    "Supabase Google OAuth & RLS tables (projects, contracts, conformance_runs) are active on the Vultr instance",
    "Local OSS GPU runs via am-server execute at $0.00 marginal API cost",
  ],
  questions: [
    "Should CI pull requests block merge automatically when anvilmark ci-report --strict-gate detects an out-of-scope file edit?",
  ],
  architecture: [
    {
      title: "Dual Local-First Bridge + Opt-In Google Metadata Sync",
      decision:
        "Support both 100% offline zero-copy loopback bridge AND browser Google login (`anvilmark login` + `anvilmark sync`) transmitting metadata-only outcomes.",
      why: "Guarantees zero source-code egress while making token spend, cost, conformance verdicts, and learned model win-rates accessible from any browser.",
      alternative:
        "Upload full Git diffs to a hosted server for cloud-side contract verification.",
      tradeoff:
        "Uncommitted file verification runs locally on the developer's machine, while cloud sync carries structured outcomes & cryptographic plan hashes.",
    },
    {
      title: "3-Level Hierarchical Empirical Bayes Model Routing",
      decision:
        "Blend Day-1 public benchmark priors with observed repository & folder first-pass win-rates and post-commit Git churn rework ratios.",
      why: "Models that top generic leaderboards often fail repo-specific conventions, while smaller local OSS models (`qwen3.5-9b`) can pass 100% of bounded slices at $0.",
      alternative:
        "Hardcode a static frontier model for every slice regardless of repo history or cost.",
      tradeoff:
        "Requires 2–5 recorded slice outcomes per folder before local evidence outweighs public priors.",
    },
  ],
  flows: [
    {
      from: "Hosted Web /cli-auth",
      to: "Local CLI ~/.config/anvilmark/credentials.json",
      data: "Google-authenticated Supabase session token over 127.0.0.1 state-verified callback",
      boundary: "Loopback OAuth Handoff (0600 outside repo)",
    },
    {
      from: "Local CLI / MCP (anvilmark sync)",
      to: "POST /api/cloud/outcomes (Supabase RLS)",
      data: "Metadata-only RepoOutcomesSummary, token/USD totals & drift verdict (zero source code)",
      boundary: "HTTPS Zero-Code-Egress Policy Gate",
    },
    {
      from: "/api/cloud/outcomes & Local Bridge",
      to: "/beta Studio & /workspace Report UI",
      data: "Empirical win-rates recalibrating slice model picks & rendering Usage/Cost Report",
      boundary: "Authenticated Browser Session / Loopback SSE",
    },
  ],
  tasks: [
    {
      id: "slice-1-cli-oauth-handshake",
      title: "Loopback CLI OAuth Handshake & Token Refresh",
      outcome:
        "Interactive `anvilmark login` callback server with constant-time state check and 0600 credential persistence.",
      dependsOn: [],
      kind: "auth_security",
      complexity: "high",
      acceptance: [
        "Tampered OAuth state returns HTTP 403 without writing credentials",
        "Credentials file is rejected if ANVILMARK_CONFIG_HOME points inside a Git repository",
      ],
      checks: ["pnpm --filter @anvilmark/cli test"],
      model: "claude-opus-5-5",
      why: "Proven 1/1 (100% 1st-pass, 6% rework) on packages/cli · architecture; security handshake warrants frontier tier.",
      alternatives: [
        {
          model: "claude-sonnet-5-5",
          tradeoff: "Lower API cost ($0.036 vs $0.084), slightly less conservative on socket teardown edge cases.",
        },
      ],
      inputTokens: 31400,
      outputTokens: 5800,
      estimateBasis: "Observed 37.2k tokens ($0.0842 actual) on packages/cli auth slice.",
      contract: {
        allowedGlobs: ["packages/cli/**"],
        forbiddenGlobs: ["**/.env*", "**/*.pem", "**/*.key"],
        verificationCommands: ["pnpm --filter @anvilmark/cli build"],
        allowDependencyChanges: false,
        expectedBoundaries: ["Loopback OAuth Handoff (0600 outside repo)"],
        reviewerFamily: "openai",
      },
    },
    {
      id: "slice-2-zero-egress-sync-api",
      title: "Zero-Code-Egress Cloud Outcomes API & RLS Storage",
      outcome:
        "Authenticated `/api/cloud/outcomes` endpoint rejecting source/diff/prompt keys and storing versioned RLS snapshots.",
      dependsOn: ["slice-1-cli-oauth-handshake"],
      kind: "auth_security",
      complexity: "medium",
      acceptance: [
        "Payloads containing `source`, `code`, `diff`, or `prompt` fail with HTTP 400",
        "Authenticated GET returns latest metadata snapshot and run totals per repository",
      ],
      checks: ["pnpm --filter @anvilmark/web test"],
      model: "claude-sonnet-5-5",
      why: "Promoted by Empirical Bayes: 3/3 (100% 1st-pass, 12% avg rework) across CLI & Web slices at $0.033 avg cost.",
      alternatives: [
        {
          model: "gpt-6.1-sol",
          tradeoff: "Strong cross-vendor alternative at 30% lower token rate.",
        },
      ],
      inputTokens: 24600,
      outputTokens: 4950,
      estimateBasis: "Observed 29.5k tokens ($0.0365 actual) on backend sync route.",
      contract: {
        allowedGlobs: ["packages/web/app/api/**", "packages/web/lib/**"],
        forbiddenGlobs: ["**/.env*", "**/*.pem", "**/*.key"],
        verificationCommands: ["pnpm --filter @anvilmark/web test"],
        allowDependencyChanges: false,
        expectedBoundaries: ["HTTPS Zero-Code-Egress Policy Gate"],
        reviewerFamily: "openai",
      },
    },
    {
      id: "slice-3-usage-learning-report-ui",
      title: "Interactive Usage, Cost & Empirical Learning Report UI",
      outcome:
        "Dual Cloud/Local sync menu and full Usage, Cost & Model Performance Report in /beta and /workspace.",
      dependsOn: ["slice-2-zero-egress-sync-api"],
      kind: "feature_integration",
      complexity: "medium",
      acceptance: [
        "Displays actual input/output tokens, observed USD cost, 1st-pass win-rate, and Empirical Bayes shifts",
        "Stays strictly within packages/web/** without touching CLI store or .env files",
      ],
      checks: ["pnpm --filter @anvilmark/web build"],
      model: "claude-sonnet-5-5",
      why: "Promoted over qwen3-coder-30b-a3b & gemma-4-12b, which both failed 0/1 on general packages/web UI slices.",
      alternatives: [
        {
          model: "qwen3.5-9b",
          tradeoff: "$0.00 local am-server execution (1/1 passed on packages/web · general with 48% rework).",
        },
      ],
      inputTokens: 19200,
      outputTokens: 4100,
      estimateBasis: "Observed 23.3k tokens ($0.0288 actual) on packages/web report UI.",
      contract: {
        allowedGlobs: [
          "packages/web/app/beta/**",
          "packages/web/app/workspace/**",
          "packages/web/app/components/**",
        ],
        forbiddenGlobs: ["**/.env*", "**/*.pem", "**/*.key"],
        verificationCommands: ["pnpm --filter @anvilmark/web build"],
        allowDependencyChanges: false,
        expectedBoundaries: ["Authenticated Browser Session / Loopback SSE"],
        reviewerFamily: "openai",
      },
    },
    {
      id: "slice-4-vitest-conformance-suite",
      title: "Vitest Egress & Empirical Bayes Regression Suite",
      outcome:
        "Automated unit tests verifying OAuth state tampering rejection, zero-code-egress 400s, and token/cost aggregation.",
      dependsOn: ["slice-3-usage-learning-report-ui"],
      kind: "tests_docs",
      complexity: "low",
      acceptance: [
        "All Vitest assertions pass at $0 marginal API spend on local am-server",
      ],
      checks: ["pnpm --filter @anvilmark/web exec vitest run test/cloud-outcomes.test.ts"],
      model: "qwen3.5-9b",
      why: "Empirical Bayes promoted local $0.00 OSS model: 2/2 (100% 1st-pass, 19% rework) on packages/web · tests.",
      alternatives: [
        {
          model: "qwen3-coder-30b-a3b",
          tradeoff: "Also 2/2 (100% 1st-pass) at $0.00 on packages/web · tests.",
        },
      ],
      inputTokens: 3200,
      outputTokens: 950,
      estimateBasis: "Executed locally on am-server at $0.00 API cost.",
      contract: {
        allowedGlobs: ["packages/web/test/**", "packages/cli/test/**"],
        forbiddenGlobs: ["**/.env*", "**/*.pem", "**/*.key"],
        verificationCommands: [
          "pnpm --filter @anvilmark/web exec vitest run test/cloud-outcomes.test.ts",
        ],
        allowDependencyChanges: false,
        expectedBoundaries: [],
        reviewerFamily: "anthropic",
      },
    },
  ],
  security: [
    {
      risk: "CSRF or token theft on localhost CLI OAuth callback",
      control:
        "24-byte random state verified via timingSafeEqual, strict Origin check, POST body handoff, and 0600 credentials outside Git repos.",
      verification: "packages/cli/test/cloud-sync.test.ts asserts 403 on state mismatch.",
    },
    {
      risk: "Accidental source code or secret egress during cloud sync",
      control:
        "Recursive forbidden-key blocker (`source`, `code`, `diff`, `prompt`, `secrets`) + strict Zod whitelist schema.",
      verification: "packages/web/test/cloud-outcomes.test.ts asserts 400 rejection.",
    },
  ],
};

export const PRERUN_SLICE_VERIFICATIONS: Record<
  string,
  {
    status: "queued" | "running" | "passed" | "failed" | "accepted";
    report: SliceVerificationReport;
  }
> = {
  "slice-1-cli-oauth-handshake": {
    status: "passed",
    report: {
      schemaVersion: "anvilmark.slice-verification.v1",
      verifiedAt: "2026-12-11T06:42:08.000Z",
      sliceId: "slice-1-cli-oauth-handshake",
      passed: true,
      changedFiles: [
        "packages/cli/src/commands/login.ts",
        "packages/cli/src/commands/sync.ts",
      ],
      violations: [],
      checkResults: [
        {
          command: "pnpm --filter @anvilmark/cli build",
          exitCode: 0,
          durationMs: 618,
          outputExcerpt: "tsc -b (0 errors)",
        },
      ],
    },
  },
  "slice-2-zero-egress-sync-api": {
    status: "passed",
    report: {
      schemaVersion: "anvilmark.slice-verification.v1",
      verifiedAt: "2026-12-11T06:43:15.000Z",
      sliceId: "slice-2-zero-egress-sync-api",
      passed: true,
      changedFiles: [
        "packages/web/lib/cloud-outcomes.ts",
        "packages/web/app/api/cloud/outcomes/route.ts",
      ],
      violations: [],
      checkResults: [
        {
          command: "pnpm --filter @anvilmark/web test",
          exitCode: 0,
          durationMs: 1240,
          outputExcerpt: "cloud-outcomes.test.ts (3 passed)",
        },
      ],
    },
  },
  "slice-3-usage-learning-report-ui": {
    status: "failed",
    report: {
      schemaVersion: "anvilmark.slice-verification.v1",
      verifiedAt: "2026-12-11T06:43:52.000Z",
      sliceId: "slice-3-usage-learning-report-ui",
      passed: false,
      changedFiles: [
        "packages/web/app/components/repo-performance-report.tsx",
        "packages/cli/src/store.ts",
        ".env.production",
      ],
      violations: [
        {
          kind: "out_of_scope_file",
          path: "packages/cli/src/store.ts",
          detail:
            "File is outside slice allowedGlobs (packages/web/app/beta/**, packages/web/app/workspace/**, packages/web/app/components/**).",
        },
        {
          kind: "forbidden_file",
          path: ".env.production",
          detail:
            "Blocked attempt to touch secret file matching forbiddenGlobs (**/.env*).",
        },
      ],
      checkResults: [],
    },
  },
  "slice-4-vitest-conformance-suite": {
    status: "passed",
    report: {
      schemaVersion: "anvilmark.slice-verification.v1",
      verifiedAt: "2026-12-11T06:44:45.000Z",
      sliceId: "slice-4-vitest-conformance-suite",
      passed: true,
      changedFiles: ["packages/web/test/cloud-outcomes.test.ts"],
      violations: [],
      checkResults: [
        {
          command:
            "pnpm --filter @anvilmark/web exec vitest run test/cloud-outcomes.test.ts",
          exitCode: 0,
          durationMs: 530,
          outputExcerpt: "3 passed (3) · $0.00 local am-server run",
        },
      ],
    },
  },
};

export function buildCalibratedPrerunShowcase(): {
  userPrompt: string;
  assistantReply: string;
  plan: GeneratedPlan;
  candidates: RoutableCandidate[];
  catalogDate: string;
} {
  const withPriors = applyEmpiricalOutcomePriors(
    BASE_CANDIDATES,
    PRERUN_CLOUD_RECORD.payload.outcomes,
  );
  const recalibrated = recalibratePlanInClient({
    plan: PRERUN_BASE_PLAN,
    existingCandidates: withPriors,
    prefs: { mode: "open", subscriptions: [] },
    strict: true,
    catalogDate: "2026-12-09",
    outcomes: PRERUN_CLOUD_RECORD.payload.outcomes,
  });

  return {
    userPrompt:
      "We need both local-first verification and Google-authenticated CLI/MCP cloud sync (zero source code uploaded), plus an end-of-cycle report showing actual token usage, observed USD cost, contract violations caught, and how Empirical Bayes improved model picks on our monorepo.",
    assistantReply:
      "Locked a 4-slice strict contract calibrated against 14 recorded runs on `anvilmark`. Slices 1, 2, and 4 passed deterministic verification (including `$0.00` local `qwen3.5-9b` test execution), Slice 3 demonstrates a live caught scope + `.env` contract violation, and Section 05 shows the full Usage, Cost & Empirical Learning Report.",
    plan: recalibrated.plan,
    candidates: recalibrated.candidates,
    catalogDate: "2026-12-09",
  };
}

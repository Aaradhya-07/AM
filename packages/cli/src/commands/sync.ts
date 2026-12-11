import { spawnSync } from "node:child_process";
import { realpath } from "node:fs/promises";

import type { ExitCode } from "../io.js";
import { EXIT } from "../io.js";
import { lines } from "../render.js";
import type { CommandContext, OptionSpec } from "./common.js";
import {
  UsageError,
  flag,
  parse,
  projectDirectory,
  stringOption,
  writeJson,
} from "./common.js";
import { measureDrift } from "./drift.js";
import { exportRepoContext } from "./export-context.js";
import { runHookGate } from "./hooks.js";
import { DEFAULT_ENDPOINT, resolveAuthenticatedSession } from "./login.js";
import {
  aggregateOutcomes,
  readSliceOutcomes,
  type RepoOutcomesSummary,
} from "./outcomes.js";
import { loadSlicePlan } from "./slice-storage.js";
import { sliceDigest } from "./slice-worktree.js";

export const SYNC_USAGE = `Usage:
  anvilmark sync [-C DIR] [--endpoint URL] [--token TOKEN] [--dry-run] [--json]

Syncs metadata-only repository outcomes (model win-rates, input/output tokens,
observed USD cost, human rework ratios) and deterministic contract/drift
verdicts to your authenticated ANVILMARK Google / Web account.

Options
  -C, --project-dir  repository root (default: current directory)
  --endpoint URL     web console endpoint (default: saved login or ${DEFAULT_ENDPOINT})
  --token TOKEN      explicit bearer token (default: saved login or ANVILMARK_API_TOKEN)
  --dry-run          print the metadata payload without transmitting
  --json             emit structured JSON response

Zero source code, prompts, file diffs, or secrets are ever uploaded.`;

const SYNC_OPTIONS: OptionSpec = {
  endpoint: { type: "string" },
  token: { type: "string" },
  "dry-run": { type: "boolean" },
  json: { type: "boolean" },
};

export interface CloudUsageTotals {
  readonly totalRuns: number;
  readonly acceptedFirstPassRuns: number;
  readonly acceptedAfterRetryRuns: number;
  readonly rejectedOrFailedRuns: number;
  readonly totalInputTokens: number;
  readonly totalOutputTokens: number;
  readonly totalObservedUsd: number;
  readonly paidRunsCount: number;
  readonly localFreeRunsCount: number;
}

export interface CloudVerificationSummary {
  readonly hasActivePlan: boolean;
  readonly planTitle: string | null;
  readonly planSha256: string | null;
  readonly totalSlices: number;
  readonly acceptedSlices: number;
  readonly driftStatus: "aligned" | "drifted" | "no_active_plan";
  readonly driftFindingsCount: number;
  readonly guardrailsPassed: boolean;
}

export interface CloudOutcomesSyncPayload {
  readonly schemaVersion: "anvilmark.cloud-outcomes.v1";
  readonly syncedAt: string;
  readonly repoName: string;
  readonly branch: string;
  readonly commitSha: string;
  readonly totalTrackedFiles: number;
  readonly languages: readonly string[];
  readonly frameworks: readonly string[];
  readonly outcomes: RepoOutcomesSummary;
  readonly usageTotals: CloudUsageTotals;
  readonly verification: CloudVerificationSummary;
}

function readGitRef(repository: string, args: readonly string[]): string | null {
  try {
    const res = spawnSync("git", [...args], {
      cwd: repository,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
    const out = res.status === 0 ? res.stdout.trim() : "";
    return out ? out : null;
  } catch {
    return null;
  }
}

export async function buildCloudOutcomesPayload(
  directory: string,
  now: string,
): Promise<CloudOutcomesSyncPayload> {
  const root = await realpath(directory);
  const [repo, outcomes, rawOutcomes, bundle, drift, gate] = await Promise.all([
    exportRepoContext(root, { now }),
    aggregateOutcomes(root, now),
    readSliceOutcomes(root).catch(() => []),
    loadSlicePlan(root).catch(() => null),
    measureDrift(root, now).catch(() => ({
      status: "no_active_plan" as const,
      items: [],
    })),
    runHookGate(root, now).catch(() => ({ passed: true, violations: [] })),
  ]);

  let acceptedFirstPassRuns = 0;
  let acceptedAfterRetryRuns = 0;
  let rejectedOrFailedRuns = 0;
  let totalInputTokens = 0;
  let totalOutputTokens = 0;
  let totalObservedUsd = 0;
  let paidRunsCount = 0;
  let localFreeRunsCount = 0;

  for (const rec of rawOutcomes) {
    if (rec.status === "accepted") {
      if (rec.retries === 0) acceptedFirstPassRuns += 1;
      else acceptedAfterRetryRuns += 1;
    } else {
      rejectedOrFailedRuns += 1;
    }
    totalInputTokens += rec.input_tokens ?? 0;
    totalOutputTokens += rec.output_tokens ?? 0;
    if (typeof rec.observed_usd === "number") {
      totalObservedUsd += rec.observed_usd;
      if (rec.observed_usd > 0) paidRunsCount += 1;
      else localFreeRunsCount += 1;
    }
  }

  const planSha = bundle ? sliceDigest(JSON.stringify(bundle)) : null;
  const acceptedSliceIds = new Set(
    rawOutcomes
      .filter(
        (r) =>
          r.status === "accepted" &&
          (planSha === null ||
            r.plan_sha256 === undefined ||
            r.plan_sha256 === planSha),
      )
      .map((r) => r.slice_id),
  );
  const totalSlices = bundle ? bundle.plan.tasks.length : 0;
  const acceptedSlices = bundle
    ? bundle.plan.tasks.filter((t) => acceptedSliceIds.has(t.id)).length
    : 0;

  const commitSha =
    (readGitRef(root, ["rev-parse", "--short=10", "HEAD"]) ?? "0000000").replace(
      /[^a-f0-9]/gi,
      "",
    ) || "0000000";
  const branchRaw =
    readGitRef(root, ["rev-parse", "--abbrev-ref", "HEAD"]) ?? "main";
  const branch = branchRaw.replace(/[^a-zA-Z0-9._/-]/g, "").slice(0, 80) || "main";

  return {
    schemaVersion: "anvilmark.cloud-outcomes.v1",
    syncedAt: now,
    repoName: outcomes.repoName,
    branch,
    commitSha,
    totalTrackedFiles: repo.totalTrackedFiles,
    languages: repo.languages.slice(0, 12),
    frameworks: repo.frameworks.slice(0, 16),
    outcomes,
    usageTotals: {
      totalRuns: rawOutcomes.length,
      acceptedFirstPassRuns,
      acceptedAfterRetryRuns,
      rejectedOrFailedRuns,
      totalInputTokens,
      totalOutputTokens,
      totalObservedUsd: Number(totalObservedUsd.toFixed(6)),
      paidRunsCount,
      localFreeRunsCount,
    },
    verification: {
      hasActivePlan: Boolean(bundle),
      planTitle: bundle ? bundle.plan.title.slice(0, 240) : null,
      planSha256: planSha,
      totalSlices,
      acceptedSlices,
      driftStatus: drift.status,
      driftFindingsCount: drift.items.length,
      guardrailsPassed: gate.passed,
    },
  };
}

export async function transmitCloudOutcomes(options: {
  readonly endpoint: string;
  readonly token: string;
  readonly payload: CloudOutcomesSyncPayload;
}): Promise<{
  readonly projectId?: string;
  readonly repoName: string;
  readonly syncedAt: string;
  readonly accountEmail?: string;
}> {
  const destination = `${options.endpoint.replace(/\/+$/, "")}/api/cloud/outcomes`;
  const response = await fetch(destination, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${options.token}`,
    },
    body: JSON.stringify(options.payload),
  });
  const text = await response.text();
  let parsed: Record<string, unknown> = {};
  try {
    parsed = JSON.parse(text) as Record<string, unknown>;
  } catch {
    // Handle non-JSON server error below.
  }
  if (!response.ok) {
    const msg =
      typeof parsed.error === "string"
        ? parsed.error
        : text.slice(0, 200) || response.statusText;
    throw new Error(`Cloud sync failed (HTTP ${response.status}): ${msg}`);
  }
  return {
    ...(typeof parsed.projectId === "string"
      ? { projectId: parsed.projectId }
      : {}),
    repoName: options.payload.repoName,
    syncedAt: options.payload.syncedAt,
    ...(typeof parsed.email === "string" ? { accountEmail: parsed.email } : {}),
  };
}

export async function syncCommand(ctx: CommandContext): Promise<ExitCode> {
  const parsed = parse(ctx.args, SYNC_OPTIONS, SYNC_USAGE);
  if (flag(parsed, "help")) {
    ctx.io.stdout(`${SYNC_USAGE}\n`);
    return EXIT.ok;
  }
  if (parsed.positionals.length > 0) {
    throw new UsageError("Unexpected positional argument", SYNC_USAGE);
  }

  const root = await realpath(projectDirectory(ctx.io, parsed));
  const payload = await buildCloudOutcomesPayload(root, ctx.io.clock());
  const dryRun = flag(parsed, "dry-run");
  const asJson = flag(parsed, "json");

  if (dryRun) {
    const rawEndpoint =
      stringOption(parsed, "endpoint") ||
      ctx.io.env.ANVILMARK_API_URL ||
      DEFAULT_ENDPOINT;
    const destination = `${rawEndpoint.replace(/\/+$/, "")}/api/cloud/outcomes`;
    if (asJson) {
      writeJson(ctx.io, { dryRun: true, destination, payload });
    } else {
      ctx.io.stdout(
        lines(
          `Dry run: metadata-only sync payload for ${destination}`,
          JSON.stringify(payload, null, 2),
        ),
      );
    }
    return EXIT.ok;
  }

  const session = await resolveAuthenticatedSession({
    env: ctx.io.env,
    homedir: ctx.io.homedir,
    projectRoot: root,
    explicitToken: stringOption(parsed, "token"),
    explicitEndpoint: stringOption(parsed, "endpoint"),
    clock: ctx.io.clock,
  });

  if (!session) {
    ctx.io.stderr(
      "error: Not logged in to ANVILMARK console. Run `anvilmark login` first (opens Google Sign-In in your browser), or pass --token.\n",
    );
    return EXIT.failed;
  }

  try {
    const result = await transmitCloudOutcomes({
      endpoint: session.endpoint,
      token: session.token,
      payload,
    });
    const email = result.accountEmail ?? session.email;
    if (asJson) {
      writeJson(ctx.io, { ok: true, ...result, usageTotals: payload.usageTotals });
    } else {
      const totalTokens =
        payload.usageTotals.totalInputTokens +
        payload.usageTotals.totalOutputTokens;
      ctx.io.stdout(
        lines(
          "✔ Synced metadata-only repository outcomes to ANVILMARK Cloud",
          ...(email ? [`  Account:       ${email}`] : []),
          `  Repository:    ${payload.repoName} (${payload.branch} @ ${payload.commitSha})`,
          `  Recorded runs: ${payload.usageTotals.totalRuns} (${payload.usageTotals.acceptedFirstPassRuns} first-pass accepted)`,
          `  Actual tokens: ${totalTokens.toLocaleString("en-US")} (${payload.usageTotals.totalInputTokens.toLocaleString("en-US")} in / ${payload.usageTotals.totalOutputTokens.toLocaleString("en-US")} out)`,
          `  Observed cost: $${payload.usageTotals.totalObservedUsd.toFixed(4)}`,
          `  Drift status:  ${payload.verification.driftStatus}`,
          `  View report:   ${session.endpoint}/beta  &  ${session.endpoint}/workspace`,
        ),
      );
    }
    return EXIT.ok;
  } catch (err) {
    ctx.io.stderr(
      `error: ${err instanceof Error ? err.message : String(err)}\n`,
    );
    return EXIT.failed;
  }
}

import { z } from "zod";
import {
  RepoOutcomesSummarySchema,
  type RepoOutcomesModelEntry,
  type RepoOutcomesSummary,
} from "./outcome-priors";

export const CLOUD_OUTCOMES_SCHEMA_VERSION =
  "anvilmark.cloud-outcomes.v1" as const;

const FORBIDDEN_EGRESS_KEYS = new Set([
  "source",
  "code",
  "file_contents",
  "files",
  "ast",
  "diff",
  "patch",
  "prompt",
  "prompts",
  "messages",
  "secrets",
  "env",
]);

/**
 * Recursively checks an incoming payload object to guarantee zero source-code,
 * raw prompt, diff, or secret field egress before schema validation.
 */
export function findForbiddenEgressField(
  value: unknown,
  depth = 0,
): string | null {
  if (depth > 8 || value === null || typeof value !== "object") {
    return null;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      const hit = findForbiddenEgressField(item, depth + 1);
      if (hit) return hit;
    }
    return null;
  }
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    if (FORBIDDEN_EGRESS_KEYS.has(key.toLowerCase())) {
      return key;
    }
    const hit = findForbiddenEgressField(child, depth + 1);
    if (hit) return hit;
  }
  return null;
}

export const CloudUsageTotalsSchema = z.strictObject({
  totalRuns: z.number().int().nonnegative().max(1_000_000),
  acceptedFirstPassRuns: z.number().int().nonnegative().max(1_000_000),
  acceptedAfterRetryRuns: z.number().int().nonnegative().max(1_000_000),
  rejectedOrFailedRuns: z.number().int().nonnegative().max(1_000_000),
  totalInputTokens: z.number().int().nonnegative().max(100_000_000_000),
  totalOutputTokens: z.number().int().nonnegative().max(100_000_000_000),
  totalObservedUsd: z.number().nonnegative().max(10_000_000),
  paidRunsCount: z.number().int().nonnegative().max(1_000_000),
  localFreeRunsCount: z.number().int().nonnegative().max(1_000_000),
});

export type CloudUsageTotals = z.infer<typeof CloudUsageTotalsSchema>;

export const CloudVerificationSummarySchema = z.strictObject({
  hasActivePlan: z.boolean(),
  planTitle: z.string().trim().max(240).nullable(),
  planSha256: z
    .string()
    .regex(/^[a-f0-9]{64}$/)
    .nullable(),
  totalSlices: z.number().int().nonnegative().max(10_000),
  acceptedSlices: z.number().int().nonnegative().max(10_000),
  driftStatus: z.enum(["aligned", "drifted", "no_active_plan"]),
  driftFindingsCount: z.number().int().nonnegative().max(10_000),
  guardrailsPassed: z.boolean(),
});

export type CloudVerificationSummary = z.infer<
  typeof CloudVerificationSummarySchema
>;

export const CloudOutcomesSyncPayloadSchema = z.strictObject({
  schemaVersion: z.literal(CLOUD_OUTCOMES_SCHEMA_VERSION),
  syncedAt: z.string().trim().min(1).max(64),
  repoName: z.string().trim().min(1).max(200),
  branch: z
    .string()
    .trim()
    .regex(/^[a-zA-Z0-9._/-]{1,80}$/),
  commitSha: z
    .string()
    .trim()
    .regex(/^[a-fA-F0-9]{7,40}$/),
  totalTrackedFiles: z.number().int().nonnegative().max(10_000_000),
  languages: z.array(z.string().trim().min(1).max(60)).max(20),
  frameworks: z.array(z.string().trim().min(1).max(80)).max(30),
  outcomes: RepoOutcomesSummarySchema,
  usageTotals: CloudUsageTotalsSchema,
  verification: CloudVerificationSummarySchema,
});

export type CloudOutcomesSyncPayload = z.infer<
  typeof CloudOutcomesSyncPayloadSchema
>;

export interface SyncedRepoRecord {
  readonly projectId: string;
  readonly repoName: string;
  readonly syncedAt: string;
  readonly snapshotCount: number;
  readonly payload: CloudOutcomesSyncPayload;
}

/**
 * Derives usage totals from a standalone `RepoOutcomesSummary` (e.g. when the
 * user connects over Local Bridge or imports `outcomes-summary.json` offline
 * without a cloud `usageTotals` envelope).
 */
export function deriveUsageTotalsFromOutcomes(
  outcomes: RepoOutcomesSummary,
  explicit?: CloudUsageTotals | null,
): CloudUsageTotals {
  if (explicit) return explicit;

  let acceptedFirstPassRuns = 0;
  let acceptedAfterRetryRuns = 0;
  let rejectedOrFailedRuns = 0;
  let totalInputTokens = 0;
  let totalOutputTokens = 0;
  let totalObservedUsd = 0;
  let paidRunsCount = 0;
  let localFreeRunsCount = 0;

  for (const row of outcomes.models) {
    const accepted = row.acceptedFirstPass + row.acceptedAfterRetry;
    acceptedFirstPassRuns += row.acceptedFirstPass;
    acceptedAfterRetryRuns += row.acceptedAfterRetry;
    rejectedOrFailedRuns += row.rejected;

    // outcomes.ts computes meanInputTokens/meanOutputTokens across accepted runs
    // (or attempts if accepted > 0). Multiply by accepted count when accepted > 0, else attempts.
    const tokenBasis = accepted > 0 ? accepted : row.attempts;
    totalInputTokens += Math.round(row.meanInputTokens * tokenBasis);
    totalOutputTokens += Math.round(row.meanOutputTokens * tokenBasis);

    if (
      typeof row.observedUsdPerAccepted === "number" &&
      Number.isFinite(row.observedUsdPerAccepted) &&
      accepted > 0
    ) {
      const bucketUsd = row.observedUsdPerAccepted * accepted;
      totalObservedUsd += bucketUsd;
      if (row.observedUsdPerAccepted > 0) paidRunsCount += accepted;
      else localFreeRunsCount += accepted;
    }
  }

  return {
    totalRuns: outcomes.totalRecordedRuns,
    acceptedFirstPassRuns,
    acceptedAfterRetryRuns,
    rejectedOrFailedRuns,
    totalInputTokens,
    totalOutputTokens,
    totalObservedUsd: Number(totalObservedUsd.toFixed(6)),
    paidRunsCount,
    localFreeRunsCount,
  };
}

export interface ModelRepoLearningInsight {
  readonly model: string;
  readonly provider: string;
  readonly scopeLabel: string;
  readonly attempts: number;
  readonly firstPassRatePct: number;
  readonly reworkPct: number;
  readonly meanTokens: number;
  readonly usdPerAccepted: number | null;
  readonly verdict: "promoted" | "scoped_specialist" | "demoted";
  readonly recommendationEffect: string;
}

/**
 * Produces human-readable Empirical Bayes learning takeaways explaining how
 * AnvilMark adjusts future recommendations on THIS repository based on recorded
 * first-pass acceptance, human rework churn, and cost.
 */
export function buildRepoLearningInsights(
  outcomes: RepoOutcomesSummary,
): ModelRepoLearningInsight[] {
  // Group rows by model as well so we can distinguish models that ace tests
  // yet fail feature/general slices ("scoped_specialist").
  const byModel = new Map<string, RepoOutcomesModelEntry[]>();
  for (const row of outcomes.models) {
    const list = byModel.get(row.model) ?? [];
    list.push(row);
    byModel.set(row.model, list);
  }

  const insights: ModelRepoLearningInsight[] = [];

  for (const row of outcomes.models) {
    const siblings = byModel.get(row.model) ?? [row];
    const firstPassRate =
      row.attempts > 0 ? row.acceptedFirstPass / row.attempts : 0;
    const firstPassRatePct = Math.round(firstPassRate * 100);
    const reworkPct = Math.round(row.meanReworkRatio * 100);
    const meanTokens = Math.round(row.meanInputTokens + row.meanOutputTokens);
    const scopeParts = [row.pathPrefix, row.taskCategory].filter(Boolean);
    const scopeLabel =
      scopeParts.length > 0 ? scopeParts.join(" · ") : "repository-wide";

    const hasFailingSibling = siblings.some(
      (s) => s !== row && s.attempts > 0 && s.acceptedFirstPass === 0,
    );
    const hasPassingSibling = siblings.some(
      (s) => s !== row && s.acceptedFirstPass > 0,
    );

    let verdict: ModelRepoLearningInsight["verdict"];
    let recommendationEffect: string;

    if (firstPassRate >= 0.7 && row.meanReworkRatio <= 0.65) {
      verdict = "promoted";
      recommendationEffect = `Promoted for ${scopeLabel}: ${row.acceptedFirstPass}/${row.attempts} passed 1st try with low human rework (${reworkPct}%). Empirical Bayes boosts routing priority here.`;
    } else if (firstPassRate >= 0.7) {
      verdict = hasFailingSibling ? "scoped_specialist" : "promoted";
      recommendationEffect = hasFailingSibling
        ? `Kept for ${scopeLabel} (${firstPassRatePct}% 1st-pass), but blocked from broader slices where it failed verification.`
        : `Accepted ${row.acceptedFirstPass}/${row.attempts} 1st-pass on ${scopeLabel}, though ${reworkPct}% post-commit rework tempers posterior boost.`;
    } else if (firstPassRate === 0 && hasPassingSibling) {
      verdict = "demoted";
      recommendationEffect = `Demoted on ${scopeLabel} (0/${row.attempts} passed): router shifts future ${row.taskCategory ?? "feature"} slices to higher-win models while retaining this model only where proven.`;
    } else {
      verdict = "demoted";
      recommendationEffect = `Demoted on ${scopeLabel} (${row.acceptedFirstPass}/${row.attempts} 1st-pass, ${row.rejected} rejected): posterior score shrunk below public benchmark prior to prevent wasted retries.`;
    }

    insights.push({
      model: row.model,
      provider: row.provider ?? "configured",
      scopeLabel,
      attempts: row.attempts,
      firstPassRatePct,
      reworkPct,
      meanTokens,
      usdPerAccepted:
        typeof row.observedUsdPerAccepted === "number"
          ? row.observedUsdPerAccepted
          : null,
      verdict,
      recommendationEffect,
    });
  }

  return insights.sort((a, b) => {
    const order = { promoted: 0, scoped_specialist: 1, demoted: 2 };
    if (order[a.verdict] !== order[b.verdict]) {
      return order[a.verdict] - order[b.verdict];
    }
    if (b.firstPassRatePct !== a.firstPassRatePct) {
      return b.firstPassRatePct - a.firstPassRatePct;
    }
    return a.reworkPct - b.reworkPct;
  });
}

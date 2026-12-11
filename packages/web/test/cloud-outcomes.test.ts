import { describe, expect, it } from "vitest";
import { POST } from "../app/api/cloud/outcomes/route";
import {
  CLOUD_OUTCOMES_SCHEMA_VERSION,
  CloudOutcomesSyncPayloadSchema,
  buildRepoLearningInsights,
  deriveUsageTotalsFromOutcomes,
  findForbiddenEgressField,
} from "../lib/cloud-outcomes";
import {
  PRERUN_CLOUD_RECORD,
  PRERUN_DRIFT_REPORT,
  PRERUN_SLICE_VERIFICATIONS,
  VULTR_DEPLOYMENT_ORIGIN,
  buildCalibratedPrerunShowcase,
} from "../lib/prerun-showcase";
import { PlanOutput } from "../lib/planner";
import { SliceVerificationReportSchema } from "../lib/slice-contracts";
import type { RepoOutcomesSummary } from "../lib/outcome-priors";

const sampleOutcomes: RepoOutcomesSummary = {
  schemaVersion: "anvilmark.outcomes-summary.v1",
  generatedAt: "2026-12-11T06:00:00.000Z",
  repoName: "anvilmark",
  totalRecordedRuns: 6,
  models: [
    {
      model: "gemma-4-12b",
      provider: "am-server",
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
      model: "gemma-4-12b",
      provider: "am-server",
      taskCategory: "tests",
      pathPrefix: "packages/web",
      attempts: 2,
      acceptedFirstPass: 2,
      acceptedAfterRetry: 0,
      rejected: 0,
      meanRetries: 0,
      meanReworkRatio: 0.95,
      meanInputTokens: 350,
      meanOutputTokens: 650,
      observedUsdPerAccepted: 0,
      lastObservedAt: "2026-11-27T18:49:12.158Z",
    },
    {
      model: "qwen3.5-9b",
      provider: "am-server",
      taskCategory: "general",
      pathPrefix: "packages/web",
      attempts: 1,
      acceptedFirstPass: 1,
      acceptedAfterRetry: 0,
      rejected: 0,
      meanRetries: 0,
      meanReworkRatio: 0.42,
      meanInputTokens: 7500,
      meanOutputTokens: 200,
      observedUsdPerAccepted: 0,
      lastObservedAt: "2026-11-27T18:51:49.903Z",
    },
    {
      model: "claude-sonnet-5-5",
      provider: "Anthropic",
      taskCategory: "backend",
      pathPrefix: "packages/cli",
      attempts: 2,
      acceptedFirstPass: 2,
      acceptedAfterRetry: 0,
      rejected: 0,
      meanRetries: 0,
      meanReworkRatio: 0.15,
      meanInputTokens: 4000,
      meanOutputTokens: 800,
      observedUsdPerAccepted: 0.024,
      lastObservedAt: "2026-12-11T05:55:00.000Z",
    },
  ],
};

describe("cloud outcomes sync policy & empirical report calculations", () => {
  it("detects and rejects any source code, prompt, or diff egress fields on POST /api/cloud/outcomes", async () => {
    expect(findForbiddenEgressField({ repoName: "am", diff: "+ const x = 1" })).toBe(
      "diff",
    );
    expect(
      findForbiddenEgressField({ nested: { prompt: "build auth" } }),
    ).toBe("prompt");

    const req = new Request("http://localhost:3000/api/cloud/outcomes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        schemaVersion: CLOUD_OUTCOMES_SCHEMA_VERSION,
        repoName: "anvilmark",
        source: "export const secret = 123;",
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
    const json = (await res.json()) as { error: string };
    expect(json.error).toContain("strictly prohibited");
    expect(json.error).toContain("source");
  });

  it("validates strict metadata-only CloudOutcomesSyncPayloadSchema", () => {
    const valid = CloudOutcomesSyncPayloadSchema.safeParse({
      schemaVersion: CLOUD_OUTCOMES_SCHEMA_VERSION,
      syncedAt: "2026-12-11T06:00:00.000Z",
      repoName: "anvilmark",
      branch: "main",
      commitSha: "97e9b834",
      totalTrackedFiles: 957,
      languages: ["TypeScript"],
      frameworks: ["Next.js", "Vitest"],
      outcomes: sampleOutcomes,
      usageTotals: {
        totalRuns: 6,
        acceptedFirstPassRuns: 5,
        acceptedAfterRetryRuns: 0,
        rejectedOrFailedRuns: 1,
        totalInputTokens: 16200,
        totalOutputTokens: 3100,
        totalObservedUsd: 0.048,
        paidRunsCount: 2,
        localFreeRunsCount: 3,
      },
      verification: {
        hasActivePlan: true,
        planTitle: "Dual Cloud/Local Sync",
        planSha256: "a".repeat(64),
        totalSlices: 4,
        acceptedSlices: 4,
        driftStatus: "aligned",
        driftFindingsCount: 0,
        guardrailsPassed: true,
      },
    });
    expect(valid.success).toBe(true);
  });

  it("derives accurate token and USD usage totals from RepoOutcomesSummary and produces Empirical Bayes learning insights", () => {
    const totals = deriveUsageTotalsFromOutcomes(sampleOutcomes);
    expect(totals.totalRuns).toBe(6);
    expect(totals.acceptedFirstPassRuns).toBe(5);
    expect(totals.rejectedOrFailedRuns).toBe(1);
    // 2*(350) + 1*(7500) + 2*(4000) = 16,200 input tokens
    expect(totals.totalInputTokens).toBe(16200);
    // 2*(650) + 1*(200) + 2*(800) = 3,100 output tokens
    expect(totals.totalOutputTokens).toBe(3100);
    // 2 * $0.024 = $0.048
    expect(totals.totalObservedUsd).toBeCloseTo(0.048, 5);
    expect(totals.paidRunsCount).toBe(2);
    expect(totals.localFreeRunsCount).toBe(3);

    const insights = buildRepoLearningInsights(sampleOutcomes);
    const qwen = insights.find(
      (i) =>
        i.model === "qwen3.5-9b" &&
        i.scopeLabel === "packages/web · general",
    );
    expect(qwen?.verdict).toBe("promoted");

    const gemmaTests = insights.find(
      (i) =>
        i.model === "gemma-4-12b" &&
        i.scopeLabel === "packages/web · tests",
    );
    expect(gemmaTests?.verdict).toBe("scoped_specialist");

    const gemmaGeneral = insights.find(
      (i) =>
        i.model === "gemma-4-12b" &&
        i.scopeLabel === "packages/web · general",
    );
    expect(gemmaGeneral?.verdict).toBe("demoted");
  });

  it("validates the 14-run pre-run presentation showcase bundle, slice verifications, and Vultr origin", () => {
    expect(VULTR_DEPLOYMENT_ORIGIN).toBe(
      "https://anvilmark-65-20-83-187.sslip.io",
    );
    const parsedCloud = CloudOutcomesSyncPayloadSchema.safeParse(
      PRERUN_CLOUD_RECORD.payload,
    );
    expect(parsedCloud.success).toBe(true);
    expect(PRERUN_CLOUD_RECORD.payload.usageTotals.totalRuns).toBe(14);
    expect(PRERUN_DRIFT_REPORT.status).toBe("aligned");

    for (const entry of Object.values(PRERUN_SLICE_VERIFICATIONS)) {
      const check = SliceVerificationReportSchema.safeParse(entry.report);
      expect(check.success).toBe(true);
    }

    const showcase = buildCalibratedPrerunShowcase();
    const planCheck = PlanOutput.safeParse({
      ...showcase.plan,
      tasks: showcase.plan.tasks.map((task) => {
        const copy = { ...task };
        delete copy.contract;
        return copy;
      }),
    });
    expect(planCheck.success).toBe(true);
    expect(showcase.candidates.some((c) => (c.observedRuns ?? 0) > 0)).toBe(
      true,
    );
  });
});

"use client";

import { useMemo } from "react";
import type { ArchitectureDriftReport } from "../../lib/bridge-client";
import {
  buildRepoLearningInsights,
  deriveUsageTotalsFromOutcomes,
  type CloudUsageTotals,
  type CloudVerificationSummary,
} from "../../lib/cloud-outcomes";
import {
  computeCatalogPriorMean,
  type RepoOutcomesSummary,
} from "../../lib/outcome-priors";
import type { RoutableCandidate } from "../../lib/routing-types";
import styles from "./repo-performance-report.module.css";

export type OutcomesSourceKind = "cloud" | "bridge" | "file" | "showcase";

export function RepoPerformanceReport({
  outcomes,
  sourceKind = "file",
  accountEmail,
  branch,
  commitSha,
  usageTotals: explicitUsageTotals,
  verification,
  driftReport,
  candidates,
  plannedTotalTokens,
  onOpenRepoMenu,
  onClearOutcomes,
  onLoadSampleReport,
}: {
  outcomes: RepoOutcomesSummary | null;
  sourceKind?: OutcomesSourceKind | undefined;
  accountEmail?: string | null | undefined;
  branch?: string | null | undefined;
  commitSha?: string | null | undefined;
  usageTotals?: CloudUsageTotals | null | undefined;
  verification?: CloudVerificationSummary | null | undefined;
  driftReport?: ArchitectureDriftReport | null | undefined;
  candidates?: readonly RoutableCandidate[] | undefined;
  plannedTotalTokens?: number | null | undefined;
  onOpenRepoMenu?: (() => void) | undefined;
  onClearOutcomes?: (() => void) | undefined;
  onLoadSampleReport?: (() => void) | undefined;
}) {
  const usage = useMemo(
    () =>
      outcomes
        ? deriveUsageTotalsFromOutcomes(outcomes, explicitUsageTotals)
        : null,
    [outcomes, explicitUsageTotals],
  );

  const insights = useMemo(
    () => (outcomes ? buildRepoLearningInsights(outcomes) : []),
    [outcomes],
  );

  const candidateDeltas = useMemo(() => {
    if (!candidates || !outcomes) return [];
    return candidates
      .filter((c) => (c.observedRuns ?? 0) > 0 && c.empiricalScore !== undefined)
      .map((c) => {
        const prior = computeCatalogPriorMean(c);
        const posterior = c.empiricalScore ?? prior;
        const deltaPct = Math.round((posterior - prior) * 100);
        return {
          model: c.model,
          label: c.label,
          priorPct: Math.round(prior * 100),
          posteriorPct: Math.round(posterior * 100),
          deltaPct,
          runs: c.observedRuns ?? 0,
        };
      });
  }, [candidates, outcomes]);

  if (!outcomes || !usage) {
    return (
      <section
        className={styles.reportCard}
        aria-label="Repository usage, cost, and learning report"
      >
        <div className={styles.emptyPrompt}>
          <div className={styles.eyebrowRow}>
            <span className={styles.eyebrow}>
              End-of-Cycle Verification, Usage &amp; Learning Report
            </span>
          </div>
          <h4>
            Connect a repository (Cloud Account or Local Bridge) to view actual
            token usage, cost &amp; learned model performance
          </h4>
          <p>
            AnvilMark gives you both options: keep everything 100% offline on
            your machine, or sign in with the same Google account in your CLI to
            sync metadata-only run outcomes (zero source code ever uploaded).
          </p>
          <div className={styles.dualModeGrid}>
            <div className={styles.modeCard}>
              <strong>Option 1 · Google Account Cloud Sync</strong>
              <p>
                Authenticate once in your browser (like Claude Code / Codex) and
                sync metadata-only token, cost, rework, and conformance stats:
              </p>
              <code>npx anvilmark login &amp;&amp; npx anvilmark sync</code>
            </div>
            <div className={styles.modeCard}>
              <strong>Option 2 · 100% Local Zero-Copy Bridge</strong>
              <p>
                No account required. Pair directly over loopback for live slice
                verification, drift radar, and Empirical Bayes routing:
              </p>
              <code>npx anvilmark bridge --port 4317</code>
            </div>
          </div>
          {(onLoadSampleReport || onOpenRepoMenu) && (
            <div className={styles.headerActions}>
              {onLoadSampleReport && (
                <button
                  type="button"
                  className={styles.actionBtn}
                  onClick={onLoadSampleReport}
                >
                  ⚡ Load Pre-Run Verified Cycle (14 runs)
                </button>
              )}
              {onOpenRepoMenu && (
                <button
                  type="button"
                  className={styles.actionBtn}
                  onClick={onOpenRepoMenu}
                >
                  Open Repo &amp; Cloud Sync Controls ↑
                </button>
              )}
            </div>
          )}
        </div>
      </section>
    );
  }

  const totalTokens = usage.totalInputTokens + usage.totalOutputTokens;
  const acceptedTotal =
    usage.acceptedFirstPassRuns + usage.acceptedAfterRetryRuns;
  const firstPassPct =
    usage.totalRuns > 0
      ? Math.round((usage.acceptedFirstPassRuns / usage.totalRuns) * 100)
      : 0;
  const effectiveUsdPerAccepted =
    acceptedTotal > 0 ? usage.totalObservedUsd / acceptedTotal : null;

  const effectiveDriftStatus =
    driftReport?.status ?? verification?.driftStatus ?? "no_active_plan";
  const effectiveDriftAlerts =
    driftReport?.items.length ?? verification?.driftFindingsCount ?? 0;

  const meanWeightedReworkPct = (() => {
    let totalAttempts = 0;
    let weightedRework = 0;
    for (const m of outcomes.models) {
      totalAttempts += m.attempts;
      weightedRework += m.meanReworkRatio * m.attempts;
    }
    return totalAttempts > 0
      ? Math.round((weightedRework / totalAttempts) * 100)
      : 0;
  })();

  const sourceBadgeClass =
    sourceKind === "cloud"
      ? `${styles.sourcePill} ${styles.sourceCloud}`
      : sourceKind === "bridge" || sourceKind === "showcase"
        ? `${styles.sourcePill} ${styles.sourceBridge}`
        : styles.sourcePill;

  const sourceLabel =
    sourceKind === "cloud"
      ? `Cloud Sync${accountEmail ? ` · ${accountEmail}` : ""}`
      : sourceKind === "bridge"
        ? "Live Local Bridge · 127.0.0.1"
        : sourceKind === "showcase"
          ? "Pre-Run Verified Showcase · 14 runs"
          : "Local Outcomes Snapshot";

  return (
    <section
      className={styles.reportCard}
      aria-label={`Usage, cost, and model performance report for ${outcomes.repoName}`}
    >
      <div className={styles.header}>
        <div className={styles.titleGroup}>
          <div className={styles.eyebrowRow}>
            <span className={styles.eyebrow}>
              Verification, Usage &amp; Empirical Repo Report
            </span>
            <span className={sourceBadgeClass}>{sourceLabel}</span>
          </div>
          <h3>
            <code>{outcomes.repoName}</code>
            {branch ? ` · ${branch}` : ""}
            {commitSha ? ` @ ${commitSha.slice(0, 8)}` : ""}
          </h3>
          <p className={styles.subtitle}>
            Actual recorded token consumption, observed cost, contract/drift
            standing, and how AnvilMark adjusted model recommendations for this
            codebase.
          </p>
        </div>

        <div className={styles.headerActions}>
          {onOpenRepoMenu && (
            <button
              type="button"
              className={styles.actionBtn}
              onClick={onOpenRepoMenu}
            >
              Switch source / Sync
            </button>
          )}
          {onClearOutcomes && (
            <button
              type="button"
              className={styles.actionBtn}
              onClick={onClearOutcomes}
              title="Temporarily detach repo outcomes to compare against Day-1 public benchmark routing"
            >
              Compare Day-1 priors (detach)
            </button>
          )}
        </div>
      </div>

      {/* 1. 4-Card KPI Strip: Tokens, Cost, Contract Verification, Win-Rate */}
      <div className={styles.kpiGrid}>
        <div className={styles.kpiBox}>
          <span className={styles.kpiLabel}>Actual Token Usage</span>
          <strong className={styles.kpiValue}>
            {totalTokens.toLocaleString("en-US")}
          </strong>
          <span className={styles.kpiDetail}>
            {usage.totalInputTokens.toLocaleString("en-US")} input ·{" "}
            {usage.totalOutputTokens.toLocaleString("en-US")} output
            {typeof plannedTotalTokens === "number" && plannedTotalTokens > 0
              ? ` (Current plan est: ${plannedTotalTokens.toLocaleString("en-US")})`
              : ""}
          </span>
        </div>

        <div className={styles.kpiBox}>
          <span className={styles.kpiLabel}>Actual Observed Cost</span>
          <strong className={styles.kpiValue}>
            ${usage.totalObservedUsd.toFixed(4)}
          </strong>
          <span className={styles.kpiDetail}>
            {usage.totalObservedUsd === 0
              ? `${usage.localFreeRunsCount || usage.totalRuns} local/OSS run(s) at $0 marginal API spend`
              : effectiveUsdPerAccepted !== null
                ? `$${effectiveUsdPerAccepted.toFixed(4)} per accepted slice (${usage.paidRunsCount} paid / ${usage.localFreeRunsCount} free)`
                : `${usage.paidRunsCount} paid API run(s)`}
          </span>
        </div>

        <div className={styles.kpiBox}>
          <span className={styles.kpiLabel}>1st-Pass Repo Win-Rate</span>
          <strong className={styles.kpiValue}>
            {firstPassPct}% ({usage.acceptedFirstPassRuns}/{usage.totalRuns})
          </strong>
          <span className={styles.kpiDetail}>
            {usage.rejectedOrFailedRuns} rejected by contract checks ·{" "}
            {meanWeightedReworkPct}% avg post-commit rework
          </span>
        </div>

        <div className={styles.kpiBox}>
          <span className={styles.kpiLabel}>Contract &amp; Drift Standing</span>
          <strong className={styles.kpiValue}>
            {effectiveDriftStatus === "aligned"
              ? "Aligned ✓"
              : effectiveDriftStatus === "drifted"
                ? `${effectiveDriftAlerts} Drift Alert${effectiveDriftAlerts === 1 ? "" : "s"}`
                : verification?.guardrailsPassed === false
                  ? "Gate Blocked"
                  : "Verified Ledger"}
          </strong>
          <span className={styles.kpiDetail}>
            {verification && verification.totalSlices > 0
              ? `${verification.acceptedSlices}/${verification.totalSlices} active plan slices accepted · Guardrails ${verification.guardrailsPassed ? "active ✓" : "alert"}`
              : "Every accepted run verified against allowedGlobs & checks"}
          </span>
        </div>
      </div>

      {/* 2. Per-Model x Codebase Folder Performance Breakdown */}
      <div className={styles.sectionBlock}>
        <div className={styles.sectionHeader}>
          <h4>Model Performance on This Repository (Folder × Task Category)</h4>
          <small>
            Measured from {outcomes.totalRecordedRuns} verified slice execution
            {outcomes.totalRecordedRuns === 1 ? "" : "s"} &amp; Git diff churn
          </small>
        </div>

        <div
          className={styles.tableWrap}
          role="region"
          aria-label="Model performance table"
          tabIndex={0}
        >
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Model &amp; Provider</th>
                <th>Repo Scope</th>
                <th>1st-Pass Acceptance</th>
                <th>Human Rework / Retries</th>
                <th>Avg Tokens (In / Out)</th>
                <th>Cost / Accepted</th>
                <th>Router Effect</th>
              </tr>
            </thead>
            <tbody>
              {outcomes.models.map((row, idx) => {
                const winPct =
                  row.attempts > 0
                    ? Math.round((row.acceptedFirstPass / row.attempts) * 100)
                    : 0;
                const reworkPct = Math.round(row.meanReworkRatio * 100);
                const scope =
                  [row.pathPrefix, row.taskCategory]
                    .filter(Boolean)
                    .join(" · ") || "repository-wide";
                const matchingInsight = insights.find(
                  (ins) =>
                    ins.model === row.model && ins.scopeLabel === scope,
                );
                const verdict = matchingInsight?.verdict ?? "scoped_specialist";
                const barClass =
                  winPct >= 70
                    ? styles.winFillGood
                    : winPct >= 40
                      ? styles.winFillWarn
                      : styles.winFillBad;
                const verdictClass =
                  verdict === "promoted"
                    ? styles.verdictPromoted
                    : verdict === "demoted"
                      ? styles.verdictDemoted
                      : styles.verdictScoped;
                const verdictText =
                  verdict === "promoted"
                    ? "Promoted ↑"
                    : verdict === "demoted"
                      ? "Demoted ↓"
                      : "Scoped Only";

                return (
                  <tr
                    key={`${row.model}-${row.pathPrefix ?? "root"}-${row.taskCategory ?? "all"}-${idx}`}
                  >
                    <td>
                      <div className={styles.modelCell}>
                        <code>{row.model}</code>
                        <small>{row.provider || "local / configured"}</small>
                      </div>
                    </td>
                    <td>
                      <span className={styles.scopeBadge}>{scope}</span>
                    </td>
                    <td>
                      <div className={styles.winBarCell}>
                        <span>
                          <strong>{winPct}%</strong> ({row.acceptedFirstPass}/
                          {row.attempts} 1st-pass
                          {row.rejected > 0 ? `, ${row.rejected} failed` : ""})
                        </span>
                        <div className={styles.winTrack} aria-hidden="true">
                          <div
                            className={barClass}
                            style={{ width: `${Math.max(6, winPct)}%` }}
                          />
                        </div>
                      </div>
                    </td>
                    <td>
                      {reworkPct}% rework · {row.meanRetries.toFixed(1)} retries
                    </td>
                    <td>
                      {Math.round(row.meanInputTokens).toLocaleString("en-US")}{" "}
                      /{" "}
                      {Math.round(row.meanOutputTokens).toLocaleString("en-US")}
                    </td>
                    <td>
                      {typeof row.observedUsdPerAccepted === "number"
                        ? row.observedUsdPerAccepted === 0
                          ? "$0.00 (Local)"
                          : `$${row.observedUsdPerAccepted.toFixed(4)}`
                        : "— (0 accepted)"}
                    </td>
                    <td>
                      <span className={verdictClass}>{verdictText}</span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* 3. How Recommendations Improved for This User's Repo */}
      {insights.length > 0 && (
        <div className={styles.sectionBlock}>
          <div className={styles.sectionHeader}>
            <h4>
              How Recommendations Improved for{" "}
              <code>{outcomes.repoName}</code> (3-Level Empirical Bayes)
            </h4>
            <small>
              Public leaderboard priors shrink toward observed repo &amp; folder
              outcomes
            </small>
          </div>

          <div className={styles.insightsGrid}>
            {insights.slice(0, 6).map((item, idx) => {
              const badgeClass =
                item.verdict === "promoted"
                  ? styles.verdictPromoted
                  : item.verdict === "demoted"
                    ? styles.verdictDemoted
                    : styles.verdictScoped;
              const badgeLabel =
                item.verdict === "promoted"
                  ? "Boosted ↑"
                  : item.verdict === "demoted"
                    ? "Routed Away ↓"
                    : "Task-Scoped";
              return (
                <div
                  key={`${item.model}-${item.scopeLabel}-${idx}`}
                  className={styles.insightItem}
                >
                  <div className={styles.insightTop}>
                    <code>{item.model}</code>
                    <span className={badgeClass}>{badgeLabel}</span>
                  </div>
                  <p>{item.recommendationEffect}</p>
                </div>
              );
            })}
          </div>

          {candidateDeltas.length > 0 && (
            <div className={styles.insightsGrid}>
              {candidateDeltas.map((delta) => (
                <div key={delta.model} className={styles.insightItem}>
                  <div className={styles.insightTop}>
                    <code>{delta.label}</code>
                    <span
                      className={
                        delta.deltaPct >= 0
                          ? styles.verdictPromoted
                          : styles.verdictDemoted
                      }
                    >
                      {delta.priorPct}% prior → {delta.posteriorPct}% calibrated
                      ({delta.deltaPct >= 0 ? `+${delta.deltaPct}` : delta.deltaPct}
                      %)
                    </span>
                  </div>
                  <p>
                    Calibrated across {delta.runs} recorded run(s) on{" "}
                    <code>{outcomes.repoName}</code>.
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

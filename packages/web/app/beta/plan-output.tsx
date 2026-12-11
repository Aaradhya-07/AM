"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";

import type {
  BetaTurnProgressSection,
  ClarificationQuestionItem,
  PlanHandoffBundle,
} from "../../lib/beta-turn";
import type { ArchitectureDriftReport } from "../../lib/bridge-client";
import type { CloudOutcomesSyncPayload } from "../../lib/cloud-outcomes";
import type { RepoOutcomesSummary } from "../../lib/outcome-priors";
import {
  RepoPerformanceReport,
  type OutcomesSourceKind,
} from "../components/repo-performance-report";
import {
  strictChecks,
  type GeneratedPlan,
  type PlanningInput,
} from "../../lib/planner";
import { computeExecutionWaves } from "../../lib/plan-mermaid";
import {
  computePlanSavingsSummary,
  estimateTaskUsd,
  quotaModeCatalog,
  subscriptionCatalog,
  type QuotaMode,
  type RoutableCandidate,
  type RoutingPreferences,
  type SubscriptionId,
} from "../../lib/routing-types";
import {
  SliceContractSchema,
  formatReviewerFamilyLabel,
  type SliceContractSpec,
  type SliceVerificationReport,
} from "../../lib/slice-contracts";
import { resolveTwoUiModelOptions } from "../../lib/slice-router";
import { FlowGraph } from "./flow-graph";
import { LocalHandoffStudio } from "./handoff-studio";
import styles from "./beta.module.css";

export interface LiveSliceVerificationState {
  status: "idle" | "queued" | "running" | "passed" | "failed" | "accepted";
  report?: SliceVerificationReport | undefined;
  error?: string | undefined;
}

const thinkingPhrases = [
  "Thinking…",
  "Evaluating scope & missing constraints…",
  "Comparing architecture & model tradeoffs…",
  "Structuring task slices & agent handoff…",
] as const;

const progressSections: readonly {
  id: BetaTurnProgressSection;
  label: string;
}[] = [
  { id: "overview", label: "Overview" },
  { id: "architecture", label: "Architecture" },
  { id: "flows", label: "Data flows" },
  { id: "tasks", label: "Task slices" },
  { id: "security", label: "Security" },
];

export function AssistantAvatar({ active = false }: { active?: boolean }) {
  return (
    <span
      className={`${styles.avatar} ${active ? styles.avatarActive : ""}`}
      aria-hidden="true"
    >
      <svg width="15" height="15" viewBox="0 0 18 18" fill="none">
        <path
          d="M9 2L11.1 6.9L16 9L11.1 11.1L9 16L6.9 11.1L2 9L6.9 6.9L9 2Z"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}

export function ThinkingRow({
  providerLabel,
  coldLoading = false,
  statusMessage,
  statusModel,
}: {
  providerLabel: string;
  coldLoading?: boolean | undefined;
  statusMessage?: string | null | undefined;
  statusModel?: string | null | undefined;
}) {
  const [elapsedMs, setElapsedMs] = useState(0);

  useEffect(() => {
    const started = Date.now();
    const timer = window.setInterval(() => {
      setElapsedMs(Date.now() - started);
    }, 100);
    return () => window.clearInterval(timer);
  }, []);

  const phrases = coldLoading
    ? [`Loading ${providerLabel} on am-server…`, ...thinkingPhrases.slice(1)]
    : thinkingPhrases;
  const index = Math.min(phrases.length - 1, Math.floor(elapsedMs / 3200));
  const activeText = statusMessage?.trim() || phrases[index];

  return (
    <div
      className={styles.assistantRow}
      role="status"
      aria-live="polite"
      aria-label="Generating response"
    >
      <AssistantAvatar active />
      <div className={styles.thinkingBody}>
        <span className={styles.shimmerText} key={activeText}>
          {activeText}
        </span>
        {statusModel && (
          <span className={styles.streamModelPill}>{statusModel}</span>
        )}
        {elapsedMs >= 1500 && (
          <span className={styles.thinkingTimer}>
            {(elapsedMs / 1000).toFixed(1)}s
          </span>
        )}
      </div>
    </div>
  );
}

export function StreamingSynthesisRow({
  architectReply,
  statusMessage,
  statusModel,
  progressSection,
  progressChars,
}: {
  architectReply: string;
  statusMessage: string | null;
  statusModel: string | null;
  progressSection: BetaTurnProgressSection | null;
  progressChars: number;
}) {
  const [elapsedMs, setElapsedMs] = useState(0);

  useEffect(() => {
    const started = Date.now();
    const timer = window.setInterval(() => {
      setElapsedMs(Date.now() - started);
    }, 100);
    return () => window.clearInterval(timer);
  }, []);

  const activeSection: BetaTurnProgressSection = progressSection ?? "overview";
  const activeIndex = Math.max(
    0,
    progressSections.findIndex((item) => item.id === activeSection),
  );

  return (
    <div className={styles.assistantRow} data-streaming="true">
      <AssistantAvatar active />
      <div className={styles.assistantContent}>
        <p className={styles.assistantProse}>{architectReply}</p>

        <div
          className={styles.synthesisProgressCard}
          role="status"
          aria-live="polite"
          aria-label="Synthesizing implementation plan"
        >
          <div className={styles.synthesisProgressTop}>
            <span className={styles.shimmerText}>
              {statusMessage?.trim() ||
                "Synthesizing architecture decisions, slices, and model routing…"}
            </span>
            <div className={styles.synthesisProgressMeta}>
              {statusModel && (
                <span className={styles.streamModelPill}>{statusModel}</span>
              )}
              <span className={styles.streamCharsBadge}>
                {progressChars.toLocaleString()} chars
              </span>
              {elapsedMs >= 1000 && (
                <span className={styles.thinkingTimer}>
                  {(elapsedMs / 1000).toFixed(1)}s
                </span>
              )}
            </div>
          </div>

          <ol
            className={styles.progressPills}
            aria-label="Plan synthesis stages"
          >
            {progressSections.map((step, index) => {
              const state =
                index < activeIndex
                  ? "done"
                  : index === activeIndex
                    ? "active"
                    : "pending";
              return (
                <li
                  key={step.id}
                  data-stage={step.id}
                  data-state={state}
                  aria-current={state === "active" ? "step" : undefined}
                  className={`${styles.progressPill} ${
                    state === "active"
                      ? styles.progressPillActive
                      : state === "done"
                        ? styles.progressPillDone
                        : ""
                  }`}
                >
                  <span className={styles.progressPillDot} aria-hidden="true">
                    {state === "done" ? "✓" : ""}
                  </span>
                  <span>{step.label}</span>
                </li>
              );
            })}
          </ol>
        </div>
      </div>
    </div>
  );
}

export function ClarificationWidget({
  questions,
  answered,
  routingPrefs,
  onRoutingPrefsChange,
  onSubmitAnswers,
  onSkipDefaults,
}: {
  questions: readonly ClarificationQuestionItem[];
  answered: boolean;
  routingPrefs: RoutingPreferences;
  onRoutingPrefsChange: (next: RoutingPreferences) => void;
  onSubmitAnswers: (summary: string) => void;
  onSkipDefaults: () => void;
}) {
  const [selected, setSelected] = useState<Record<string, string[]>>({});
  const [customNotes, setCustomNotes] = useState("");

  function toggleOption(question: ClarificationQuestionItem, option: string) {
    if (answered) return;
    setSelected((current) => {
      const existing = current[question.id] ?? [];
      if (question.allowMultiple) {
        const next = existing.includes(option)
          ? existing.filter((item) => item !== option)
          : [...existing, option];
        return { ...current, [question.id]: next };
      }
      return {
        ...current,
        [question.id]: existing[0] === option ? [] : [option],
      };
    });
  }

  function toggleSubscription(subId: SubscriptionId) {
    if (answered) return;
    const exists = routingPrefs.subscriptions.includes(subId);
    const nextSubs = exists
      ? routingPrefs.subscriptions.filter((id) => id !== subId)
      : [...routingPrefs.subscriptions, subId];
    onRoutingPrefsChange({
      mode: nextSubs.length > 0 ? "subscriptions" : "open",
      subscriptions: nextSubs,
    });
  }

  const hasAnySelection =
    Object.values(selected).some((items) => items.length > 0) ||
    customNotes.trim().length > 0;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (answered) return;
    const lines: string[] = [];
    for (const q of questions) {
      const picks = selected[q.id];
      if (picks && picks.length > 0) {
        lines.push(`- ${q.question}: ${picks.join(", ")}`);
      }
    }
    if (customNotes.trim()) {
      lines.push(`- Additional context: ${customNotes.trim()}`);
    }
    if (lines.length === 0) {
      onSkipDefaults();
      return;
    }
    onSubmitAnswers(lines.join("\n"));
  }

  if (answered) {
    return (
      <div className={styles.clarifyCollapsed}>
        <span>Clarification choices applied ✓</span>
      </div>
    );
  }

  return (
    <form className={styles.clarifyCard} onSubmit={submit}>
      <div className={styles.clarifyList}>
        {questions.map((q, idx) => {
          const picks = selected[q.id] ?? [];
          return (
            <div className={styles.clarifyItem} key={q.id}>
              <div className={styles.clarifyPrompt}>
                <span className={styles.clarifyIndex}>
                  {String(idx + 1).padStart(2, "0")}
                </span>
                <div>
                  <h4>{q.question}</h4>
                  <p>{q.why}</p>
                </div>
              </div>
              <div className={styles.optionChips}>
                {q.options.map((opt) => {
                  const active = picks.includes(opt);
                  return (
                    <button
                      key={opt}
                      type="button"
                      aria-pressed={active}
                      className={`${styles.optionChip} ${active ? styles.optionChipActive : ""}`}
                      onClick={() => toggleOption(q, opt)}
                    >
                      {opt}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}

        <div className={styles.clarifyItem}>
          <div className={styles.clarifyPrompt}>
            <span className={styles.clarifyIndex}>AI</span>
            <div>
              <h4>Which coding subscriptions or tools do you use?</h4>
              <p>
                Tailors task-by-task model picks to subscriptions you already
                pay for, or chooses openly for best quality &amp; cost.
              </p>
            </div>
          </div>
          <div className={styles.optionChips}>
            <button
              type="button"
              aria-pressed={routingPrefs.mode === "open"}
              className={`${styles.optionChip} ${routingPrefs.mode === "open" ? styles.optionChipActive : ""}`}
              onClick={() =>
                onRoutingPrefsChange({ mode: "open", subscriptions: [] })
              }
            >
              Open best-fit (unrestricted)
            </button>
            {subscriptionCatalog.map((sub) => {
              const isSelected =
                routingPrefs.mode === "subscriptions" &&
                routingPrefs.subscriptions.includes(sub.id);
              return (
                <button
                  key={sub.id}
                  type="button"
                  aria-pressed={isSelected}
                  className={`${styles.optionChip} ${isSelected ? styles.optionChipActive : ""}`}
                  onClick={() => toggleSubscription(sub.id)}
                >
                  {sub.shortLabel}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className={styles.clarifyNotesRow}>
        <input
          type="text"
          value={customNotes}
          onChange={(event) => setCustomNotes(event.target.value)}
          placeholder="Optional: add stack details, constraints, or anything else…"
          maxLength={600}
        />
      </div>

      <div className={styles.clarifyFooter}>
        <button type="submit" className={styles.primaryAction}>
          {hasAnySelection
            ? "Build plan with selections →"
            : "Continue with sensible defaults →"}
        </button>
        {hasAnySelection && (
          <button
            type="button"
            className={styles.ghostAction}
            onClick={onSkipDefaults}
          >
            Skip &amp; use defaults
          </button>
        )}
      </div>
    </form>
  );
}

export function ErrorCard({
  error,
  needsKey,
  provider,
  providerLabel,
  apiKey,
  onApiKeyChange,
  onRetry,
}: {
  error: string;
  needsKey: boolean;
  provider: PlanningInput["provider"];
  providerLabel: string;
  apiKey: string;
  onApiKeyChange: (next: string) => void;
  onRetry: (overrideKey?: string) => void;
}) {
  const [inlineKey, setInlineKey] = useState(apiKey);

  useEffect(() => {
    setInlineKey(apiKey);
  }, [apiKey]);

  function handleKeySubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = inlineKey.trim();
    if (!trimmed) return;
    onApiKeyChange(trimmed);
    onRetry(trimmed);
  }

  return (
    <div className={styles.errorCard} role="alert">
      <div className={styles.errorTop}>
        <span className={styles.errorDot} aria-hidden="true" />
        <div>
          <h3>
            {needsKey
              ? `Connect a ${providerLabel} API key to continue`
              : "Could not complete this turn"}
          </h3>
          <p>{error}</p>
        </div>
      </div>

      {needsKey && provider !== "configured" && (
        <form className={styles.inlineKeyForm} onSubmit={handleKeySubmit}>
          <label className="sr-only" htmlFor="beta-inline-key">
            {providerLabel} API key
          </label>
          <input
            id="beta-inline-key"
            type="password"
            autoComplete="off"
            value={inlineKey}
            onChange={(event) => {
              setInlineKey(event.target.value);
              onApiKeyChange(event.target.value);
            }}
            placeholder={`Paste your ${providerLabel} API key…`}
          />
          <button
            type="submit"
            className={styles.primaryAction}
            disabled={!inlineKey.trim()}
          >
            Continue
          </button>
        </form>
      )}

      {!needsKey && (
        <div className={styles.errorActions}>
          <button
            type="button"
            className={styles.primaryAction}
            onClick={() => onRetry()}
          >
            Try again
          </button>
        </div>
      )}
    </div>
  );
}

export function PlanArtifactView({
  plan,
  candidates,
  catalogDate,
  strict,
  quotaMode,
  routingPrefs,
  customArchitectureMermaid,
  editedArchitectureIndices = [],
  driftReport,
  onRefreshDrift,
  bridgeConnected = false,
  bridgeRepoName = null,
  onApplyOverBridge,
  sliceVerifications,
  onVerifySlice,
  onSelectQuestion,
  onUpdateTaskModel,
  onUpdateTaskContract,
  onSwapArchitectureDecision,
  onUpdateFlows,
  onSimulateRoutingPrefs,
  onToggleStrict,
  repoOutcomes = null,
  outcomesSourceKind = "file",
  accountEmail = null,
  cloudPayload = null,
  onOpenRepoMenu,
  onClearOutcomes,
  onLoadSampleReport,
}: {
  plan: GeneratedPlan;
  candidates: readonly RoutableCandidate[];
  catalogDate: string;
  strict: boolean;
  quotaMode?: QuotaMode | undefined;
  routingPrefs?: RoutingPreferences | undefined;
  customArchitectureMermaid?: string | undefined;
  editedArchitectureIndices?: readonly number[] | undefined;
  driftReport?: ArchitectureDriftReport | null | undefined;
  onRefreshDrift?: (() => void) | undefined;
  bridgeConnected?: boolean | undefined;
  bridgeRepoName?: string | null | undefined;
  onApplyOverBridge?:
    | ((bundle: PlanHandoffBundle) => Promise<{ writtenFiles: string[] }>)
    | undefined;
  sliceVerifications?:
    Readonly<Record<string, LiveSliceVerificationState>> | undefined;
  onVerifySlice?: ((sliceId: string) => void) | undefined;
  onSelectQuestion: (question: string) => void;
  onUpdateTaskModel?:
    ((taskIndex: number, nextModel: string) => void) | undefined;
  onUpdateTaskContract?:
    ((taskIndex: number, nextContract: SliceContractSpec) => void) | undefined;
  onSwapArchitectureDecision?: ((decisionIndex: number) => void) | undefined;
  onUpdateFlows?:
    | ((
        nextFlows: GeneratedPlan["flows"],
        customMermaid?: string | undefined,
      ) => void)
    | undefined;
  onSimulateRoutingPrefs?: ((next: RoutingPreferences) => void) | undefined;
  onToggleStrict?: ((nextStrict: boolean) => void) | undefined;
  repoOutcomes?: RepoOutcomesSummary | null | undefined;
  outcomesSourceKind?: OutcomesSourceKind | undefined;
  accountEmail?: string | null | undefined;
  cloudPayload?: CloudOutcomesSyncPayload | null | undefined;
  onOpenRepoMenu?: (() => void) | undefined;
  onClearOutcomes?: (() => void) | undefined;
  onLoadSampleReport?: (() => void) | undefined;
}) {
  const [editingContractId, setEditingContractId] = useState<string | null>(
    null,
  );
  const [runMultiplier, setRunMultiplier] = useState<1 | 1.35 | 5>(1);
  const [liveUpdateFlash, setLiveUpdateFlash] = useState(false);
  const lastRoutingSignatureRef = useRef<string | null>(null);
  const [contractDraft, setContractDraft] = useState<{
    allowedGlobsText: string;
    forbiddenGlobsText: string;
    verificationCommandsText: string;
    allowDependencyChanges: boolean;
    error: string | null;
  } | null>(null);
  const pinnedModelIdsCacheRef = useRef<Map<string, [string, string]>>(
    new Map(),
  );

  const totalTokens = plan.tasks.reduce(
    (sum, t) => sum + t.inputTokens + t.outputTokens,
    0,
  );
  const waveSummary = computeExecutionWaves(plan.tasks);
  const savings = computePlanSavingsSummary(plan.tasks, candidates);
  const editedSet = new Set(editedArchitectureIndices);

  const routingSignature = `${plan.tasks.map((t) => `${t.id}:${t.model}`).join("|")}|${strict ? "1" : "0"}|${runMultiplier}|${quotaMode ?? ""}|${routingPrefs?.mode ?? ""}:${(routingPrefs?.subscriptions ?? []).join(",")}`;

  useEffect(() => {
    if (lastRoutingSignatureRef.current === null) {
      lastRoutingSignatureRef.current = routingSignature;
      return;
    }
    if (lastRoutingSignatureRef.current !== routingSignature) {
      lastRoutingSignatureRef.current = routingSignature;
      setLiveUpdateFlash(true);
      const timer = window.setTimeout(() => setLiveUpdateFlash(false), 1600);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [routingSignature]);

  function toggleSimulatorSubscription(subId: SubscriptionId) {
    if (!onSimulateRoutingPrefs || !routingPrefs) return;
    const exists =
      routingPrefs.mode === "subscriptions" &&
      routingPrefs.subscriptions.includes(subId);
    const nextSubs = exists
      ? routingPrefs.subscriptions.filter((id) => id !== subId)
      : [...routingPrefs.subscriptions, subId];
    onSimulateRoutingPrefs({
      mode: nextSubs.length > 0 ? "subscriptions" : "open",
      subscriptions: nextSubs,
      quotaMode: routingPrefs.quotaMode ?? quotaMode ?? "plenty",
    });
  }

  function openContractEditor(taskId: string, contract?: SliceContractSpec) {
    if (editingContractId === taskId) {
      setEditingContractId(null);
      setContractDraft(null);
      return;
    }
    setEditingContractId(taskId);
    setContractDraft({
      allowedGlobsText: (contract?.allowedGlobs ?? []).join(", "),
      forbiddenGlobsText: (contract?.forbiddenGlobs ?? [".env", ".env.*"]).join(
        ", ",
      ),
      verificationCommandsText: (contract?.verificationCommands ?? []).join(
        "\n",
      ),
      allowDependencyChanges: Boolean(contract?.allowDependencyChanges),
      error: null,
    });
  }

  function saveContractDraft(taskIndex: number, existing?: SliceContractSpec) {
    if (!contractDraft || !onUpdateTaskContract) return;
    const allowedGlobs = contractDraft.allowedGlobsText
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const forbiddenGlobs = contractDraft.forbiddenGlobsText
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const verificationCommands = contractDraft.verificationCommandsText
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);

    const parsed = SliceContractSchema.safeParse({
      allowedGlobs,
      forbiddenGlobs,
      verificationCommands,
      allowDependencyChanges: contractDraft.allowDependencyChanges,
      expectedBoundaries: existing?.expectedBoundaries ?? [],
      ...(existing?.reviewerFamily
        ? { reviewerFamily: existing.reviewerFamily }
        : {}),
    });

    if (!parsed.success) {
      setContractDraft({
        ...contractDraft,
        error:
          "Use repo-relative POSIX globs (no leading '/' or '..') and non-empty check commands.",
      });
      return;
    }

    onUpdateTaskContract(taskIndex, parsed.data);
    setEditingContractId(null);
    setContractDraft(null);
  }

  return (
    <div className={styles.planArtifact}>
      <article className={styles.specDocument}>
        {/* ------------------------------------------------------------------
            Title Block & Telemetry Readout Matrix
            ------------------------------------------------------------------ */}
        <header id="spec-overview" className={styles.specTitleBlock}>
          <div className={styles.specTitleMain}>
            <div className={styles.specDocMeta}>
              <span className={styles.sectionEyebrow}>
                Architecture &amp; task plan
              </span>
              <span className={styles.specCatalogStamp}>
                Catalog snapshot {catalogDate}
              </span>
            </div>
            <h2>{plan.title}</h2>
            <p className={styles.planGoal}>{plan.goal}</p>
            <p className={styles.planAudience}>
              <strong>Target users</strong> {plan.users}
            </p>
          </div>

          <div
            className={styles.telemetryMatrix}
            aria-label="Specification telemetry summary"
          >
            <div className={styles.telemetryCell}>
              <span className={styles.telemetryLabel}>Execution topology</span>
              <strong className={styles.telemetryValue}>
                {plan.tasks.length}{" "}
                {plan.tasks.length === 1 ? "slice" : "slices"} ·{" "}
                {waveSummary.waves.length}{" "}
                {waveSummary.waves.length === 1 ? "wave" : "waves"}
              </strong>
              <span className={styles.telemetrySub}>
                {waveSummary.maxParallelism > 1
                  ? `${waveSummary.maxParallelism}x parallel ready`
                  : "Sequential execution"}
              </span>
            </div>

            <div className={styles.telemetryCell}>
              <span className={styles.telemetryLabel}>Architecture</span>
              <strong className={styles.telemetryValue}>
                {plan.architecture.length}{" "}
                {plan.architecture.length === 1 ? "decision" : "decisions"}
              </strong>
              <span className={styles.telemetrySub}>
                {plan.flows.length}{" "}
                {plan.flows.length === 1
                  ? "declared boundary flow"
                  : "declared boundary flows"}
              </span>
            </div>

            <div className={styles.telemetryCell}>
              <span className={styles.telemetryLabel}>Token budget</span>
              <strong className={styles.telemetryValue}>
                ~{Math.round(totalTokens * runMultiplier).toLocaleString()}{" "}
                tokens
              </strong>
              <span className={styles.telemetrySub}>
                {runMultiplier > 1
                  ? `${runMultiplier}x scenario multiplier`
                  : "Single-pass baseline"}
              </span>
            </div>

            <div className={styles.telemetryCell}>
              <span className={styles.telemetryLabel}>
                Routed API-equivalent est.
              </span>
              {savings && savings.frontierBaselineUsd > 0 ? (
                <>
                  <strong
                    className={`${styles.telemetryValue} ${styles.telemetryValueAccent}`}
                  >
                    ${(savings.routedUsd * runMultiplier).toFixed(4)}
                  </strong>
                  <span className={styles.telemetrySub}>
                    {savings.savedPercent > 0
                      ? `~${savings.savedPercent}% lower than running every slice on ${savings.frontierModelLabel} ($${(savings.frontierBaselineUsd * runMultiplier).toFixed(4)})`
                      : `Matched against ${savings.frontierModelLabel}`}
                  </span>
                </>
              ) : (
                <>
                  <strong className={styles.telemetryValue}>$0.0000</strong>
                  <span className={styles.telemetrySub}>
                    Local OSS / subscription pool
                  </span>
                </>
              )}
            </div>
          </div>
        </header>

        {/* ------------------------------------------------------------------
            Compact Hardware-Style What-If Routing & Quota Instrument Bar
            ------------------------------------------------------------------ */}
        <div
          className={styles.whatIfBar}
          role="region"
          aria-label="What-If routing and quota simulator"
        >
          <div className={styles.whatIfGroup}>
            <span className={styles.whatIfGroupLabel}>What-If Scale</span>
            <div
              className={styles.whatIfSegmented}
              role="group"
              aria-label="Execution run multiplier"
            >
              {(
                [
                  { mult: 1, label: "1x Single pass" },
                  { mult: 1.35, label: "1.35x w/ retries" },
                  { mult: 5, label: "5x Team sprint" },
                ] as const
              ).map((item) => (
                <button
                  key={item.mult}
                  type="button"
                  aria-pressed={runMultiplier === item.mult}
                  className={`${styles.whatIfChip} ${
                    runMultiplier === item.mult ? styles.whatIfChipActive : ""
                  }`}
                  onClick={() => setRunMultiplier(item.mult)}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {onToggleStrict && (
            <div className={styles.whatIfGroup}>
              <span className={styles.whatIfGroupLabel}>Review Gate</span>
              <button
                type="button"
                aria-pressed={strict}
                className={`${styles.whatIfChip} ${
                  strict ? styles.whatIfChipActive : ""
                }`}
                onClick={() => onToggleStrict(!strict)}
              >
                {strict ? "Strict gate: ON ✓" : "Strict gate: OFF"}
              </button>
            </div>
          )}

          {onSimulateRoutingPrefs && routingPrefs && (
            <>
              <div
                className={styles.whatIfGroup}
                role="group"
                aria-label="Simulate coding subscriptions"
              >
                <span className={styles.whatIfGroupLabel}>Pool</span>
                <div className={styles.whatIfPillRow}>
                  <button
                    type="button"
                    aria-pressed={routingPrefs.mode === "open"}
                    className={`${styles.whatIfChip} ${
                      routingPrefs.mode === "open"
                        ? styles.whatIfChipActive
                        : ""
                    }`}
                    onClick={() =>
                      onSimulateRoutingPrefs({
                        mode: "open",
                        subscriptions: [],
                        quotaMode:
                          routingPrefs.quotaMode ?? quotaMode ?? "plenty",
                      })
                    }
                  >
                    Open best-fit
                  </button>
                  {subscriptionCatalog.map((sub) => {
                    const active =
                      routingPrefs.mode === "subscriptions" &&
                      routingPrefs.subscriptions.includes(sub.id);
                    return (
                      <button
                        key={sub.id}
                        type="button"
                        aria-pressed={active}
                        className={`${styles.whatIfChip} ${
                          active ? styles.whatIfChipActive : ""
                        }`}
                        onClick={() => toggleSimulatorSubscription(sub.id)}
                      >
                        {sub.shortLabel}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div
                className={styles.whatIfGroup}
                role="group"
                aria-label="Simulate frontier quota mode"
              >
                <span className={styles.whatIfGroupLabel}>Quota</span>
                <div className={styles.whatIfSegmented}>
                  {quotaModeCatalog.map((q) => {
                    const currentQuota =
                      routingPrefs.quotaMode ?? quotaMode ?? "plenty";
                    const active = currentQuota === q.id;
                    return (
                      <button
                        key={q.id}
                        type="button"
                        aria-pressed={active}
                        className={`${styles.whatIfChip} ${
                          active ? styles.whatIfChipActive : ""
                        }`}
                        onClick={() =>
                          onSimulateRoutingPrefs({
                            ...routingPrefs,
                            quotaMode: q.id,
                          })
                        }
                      >
                        {q.shortLabel}
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </div>

        {/* ------------------------------------------------------------------
            Sticky Quick-Jump Spec Nav & Live Status Strip
            ------------------------------------------------------------------ */}
        <nav
          className={styles.specQuickNav}
          aria-label="Specification section navigation"
        >
          <div className={styles.specQuickNavLinks}>
            <a href="#spec-overview">Overview</a>
            <a href="#spec-scope">01 Scope</a>
            <a href="#spec-architecture">02 Architecture</a>
            <a href="#spec-slices">
              03 Slices ({plan.tasks.length})
            </a>
            <a href="#spec-handoff">04 Handoff</a>
            <a href="#spec-report">05 Usage &amp; Learning</a>
          </div>
          <div className={styles.specQuickNavStatus}>
            {liveUpdateFlash && (
              <span className={styles.liveRecalcPill} role="status">
                Recalculated live
              </span>
            )}
            {driftReport && (
              <span
                className={
                  driftReport.items.length > 0
                    ? styles.quickNavDriftAlert
                    : styles.quickNavDriftAligned
                }
              >
                {driftReport.items.length > 0
                  ? `Drift: ${driftReport.items.length} alert${driftReport.items.length === 1 ? "" : "s"}`
                  : "Drift Radar: Aligned ✓"}
              </span>
            )}
          </div>
        </nav>

        {/* ------------------------------------------------------------------
            01 // Scope, Non-Goals, Assumptions & Open Refinements Ledger
            ------------------------------------------------------------------ */}
        <section id="spec-scope" className={styles.specSection}>
          <div className={styles.specSectionBar}>
            <span className={styles.specSectionIndex}>01</span>
            <span className={styles.sectionEyebrow}>Boundaries &amp; Scope</span>
            <h3>Scope, constraints &amp; open refinements</h3>
          </div>

          <div className={styles.scopeLedgerGrid}>
            <PlanList title="In scope" values={plan.scope} />
            <PlanList title="Explicit non-goals" values={plan.nonGoals} />
            <PlanList title="Assumptions" values={plan.assumptions} />
            {plan.questions.length > 0 && (
              <div className={styles.planSubcard}>
                <h4>Open refinements</h4>
                <ul className={styles.questionList}>
                  {plan.questions.map((question, index) => (
                    <li key={index}>
                      <button
                        type="button"
                        className={styles.questionChip}
                        onClick={() => onSelectQuestion(question)}
                      >
                        <span>{question}</span>
                        <span
                          className={styles.questionReply}
                          aria-hidden="true"
                        >
                          Answer ↵
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </section>

        {/* ------------------------------------------------------------------
            02 // Architecture Decision Records (ADRs) & Schematic Diagrams
            ------------------------------------------------------------------ */}
        <section id="spec-architecture" className={styles.specSection}>
          <div className={styles.specSectionBar}>
            <span className={styles.specSectionIndex}>02</span>
            <span className={styles.sectionEyebrow}>Architecture</span>
            <h3>Key decisions &amp; rejected alternatives</h3>
          </div>

          {plan.architecture.length > 0 && (
            <div className={styles.adrLedger}>
              {plan.architecture.map((choice, index) => {
                const isEdited = editedSet.has(index);
                return (
                  <div className={styles.adrRecord} key={index}>
                    <div className={styles.adrHeader}>
                      <div className={styles.decisionTitleRow}>
                        <span className={styles.adrCode}>
                          ADR-{String(index + 1).padStart(2, "0")}
                        </span>
                        <h4>{choice.title}</h4>
                        {isEdited && (
                          <span className={styles.editedBadge}>Edited</span>
                        )}
                      </div>
                      {onSwapArchitectureDecision && (
                        <button
                          type="button"
                          className={styles.swapDecisionBtn}
                          aria-label={`Swap ${choice.title} with alternative`}
                          onClick={() => onSwapArchitectureDecision(index)}
                        >
                          Swap with alternative ⇄
                        </button>
                      )}
                    </div>

                    <div className={styles.adrDecisionStrip}>
                      <span className={styles.adrSelectedTag}>Selected</span>
                      <p className={styles.decisionBody}>{choice.decision}</p>
                    </div>

                    <dl className={styles.adrMetaGrid}>
                      <div className={styles.adrMetaCell}>
                        <dt>Why</dt>
                        <dd>{choice.why}</dd>
                      </div>
                      <div className={styles.adrMetaCell}>
                        <dt>Rejected alternative</dt>
                        <dd>{choice.alternative}</dd>
                      </div>
                      <div className={styles.adrMetaCell}>
                        <dt>Tradeoff</dt>
                        <dd>{choice.tradeoff}</dd>
                      </div>
                    </dl>
                  </div>
                );
              })}
            </div>
          )}

          <FlowGraph
            flows={plan.flows}
            plan={plan}
            candidates={candidates}
            customArchitectureMermaid={customArchitectureMermaid}
            driftReport={driftReport}
            onRefreshDrift={onRefreshDrift}
            onUpdateFlows={onUpdateFlows}
          />
        </section>

        {/* ------------------------------------------------------------------
            03 // Execution Slices & Calibrated Model Routing Work Orders
            ------------------------------------------------------------------ */}
        <section id="spec-slices" className={styles.specSection}>
          <div className={styles.specSectionBar}>
            <span className={styles.specSectionIndex}>03</span>
            <span className={styles.sectionEyebrow}>
              Execution &amp; model routing
            </span>
            <h3>Ordered task slices</h3>
            <span className={styles.specSectionHint}>
              Switch any slice model inline to recalculate rationale, costs,
              DAG waves, and IDE handoff artifacts live.
            </span>
          </div>

          <ol className={styles.taskList}>
            {plan.tasks.map((task, index) => {
              const candidate = candidates.find((c) => c.model === task.model);
              const baseTaskUsd = candidate
                ? estimateTaskUsd(task, candidate)
                : null;
              const taskUsd =
                baseTaskUsd !== null ? baseTaskUsd * runMultiplier : null;
              const hasCandidateInList = candidates.some(
                (c) => c.model === task.model,
              );
              const pairCacheKey = `${plan.title}::${task.id}::${candidates
                .map((c) => c.model)
                .join(",")}`;
              const cachedIds =
                pinnedModelIdsCacheRef.current.get(pairCacheKey);
              const twoOptions = resolveTwoUiModelOptions({
                task,
                projectScale: plan.projectScale,
                planTitle: plan.title,
                planGoal: plan.goal,
                candidates,
                strict,
                pinnedModelIds: cachedIds,
              });
              if (!cachedIds && twoOptions.length >= 2) {
                pinnedModelIdsCacheRef.current.set(pairCacheKey, [
                  twoOptions[0]!.candidate.model,
                  twoOptions[1]!.candidate.model,
                ]);
              }
              const isCustomThirdModel =
                twoOptions.length > 0 &&
                !twoOptions.some((opt) => opt.candidate.model === task.model);

              return (
                <li key={task.id} className={styles.taskCard}>
                  <div className={styles.taskHeader}>
                    <div className={styles.taskHeaderLeft}>
                      <span className={styles.taskIndex}>
                        SLICE {String(index + 1).padStart(2, "0")}
                      </span>
                      <div className={styles.taskTitleGroup}>
                        <h4>{task.title}</h4>
                        {task.dependsOn.length > 0 && (
                          <p className={styles.taskDeps}>
                            <strong>Depends on</strong>{" "}
                            {task.dependsOn
                              .map(
                                (id) =>
                                  plan.tasks.find((entry) => entry.id === id)
                                    ?.title ?? id,
                              )
                              .join(", ")}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className={styles.taskBadges}>
                      {sliceVerifications?.[task.id] &&
                        sliceVerifications[task.id]!.status !== "idle" && (
                          <span
                            className={`${styles.sliceVerifyBadge} ${
                              sliceVerifications[task.id]!.status ===
                                "passed" ||
                              sliceVerifications[task.id]!.status === "accepted"
                                ? styles.sliceVerifyPassed
                                : sliceVerifications[task.id]!.status ===
                                    "failed"
                                  ? styles.sliceVerifyFailed
                                  : styles.sliceVerifyRunning
                            }`}
                          >
                            {sliceVerifications[task.id]!.status === "passed"
                              ? "Verified ✓"
                              : sliceVerifications[task.id]!.status ===
                                  "accepted"
                                ? "Accepted ✓"
                                : sliceVerifications[task.id]!.status ===
                                    "failed"
                                  ? `Failed (${sliceVerifications[task.id]!.report?.violations.length ?? 1})`
                                  : sliceVerifications[task.id]!.status ===
                                      "running"
                                    ? "Verifying…"
                                    : "Queued"}
                          </span>
                        )}
                      {candidate?.observedRuns &&
                        candidate.observedRuns > 0 &&
                        candidate.observedFirstPassRate !== undefined && (
                          <span
                            className={styles.empiricalBadge}
                            title={candidate.empiricalNote}
                          >
                            Proven:{" "}
                            {Math.round(candidate.observedFirstPassRate * 100)}%
                            1st-pass ({candidate.observedRuns})
                          </span>
                        )}
                      {candidate && (
                        <span
                          className={`${styles.tierPill} ${
                            candidate.tier === "frontier"
                              ? styles.tierFrontier
                              : candidate.tier === "balanced"
                                ? styles.tierBalanced
                                : styles.tierFast
                          }`}
                        >
                          {candidate.tier}
                        </span>
                      )}
                      {onUpdateTaskModel && candidates.length > 0 ? (
                        <select
                          className={`${styles.modelSelect} ${
                            isCustomThirdModel ? styles.modelSelectCustom : ""
                          }`}
                          aria-label={`Model for ${task.title}`}
                          title="Switch to any available execution model"
                          value={task.model}
                          onChange={(event) =>
                            onUpdateTaskModel(index, event.target.value)
                          }
                        >
                          {!hasCandidateInList && (
                            <option value={task.model}>{task.model}</option>
                          )}
                          {candidates.map((option) => (
                            <option key={option.model} value={option.model}>
                              {twoOptions.some(
                                (o) => o.candidate.model === option.model,
                              )
                                ? option.label
                                : `Other · ${option.label}`}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className={styles.modelBadge}>
                          {candidate?.label ?? task.model}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className={styles.taskWorkOrderBody}>
                    {/* Left Zone: Deliverable, Acceptance, Checks & Contract */}
                    <div className={styles.taskSpecCol}>
                      <p className={styles.taskOutcome}>{task.outcome}</p>

                      <div className={styles.taskChecksGrid}>
                        <PlanList
                          title="Done when"
                          values={task.acceptance}
                          compact
                        />
                        <PlanList
                          title="Verification checks"
                          values={task.checks}
                          compact
                        />
                      </div>

                      {task.contract && (
                        <div className={styles.sliceContractBox}>
                          <div className={styles.sliceContractBar}>
                            <div className={styles.sliceContractSummary}>
                              <span className={styles.contractTag}>
                                Contract
                              </span>
                              <span>
                                <strong>Scope:</strong>{" "}
                                <code>
                                  {task.contract.allowedGlobs.length > 0
                                    ? task.contract.allowedGlobs.join(", ")
                                    : "unrestricted"}
                                </code>
                              </span>
                              <span>
                                <strong>Deps:</strong>{" "}
                                {task.contract.allowDependencyChanges
                                  ? "allowed"
                                  : "locked"}
                              </span>
                              {task.contract.reviewerFamily && (
                                <span>
                                  <strong>Adversarial review:</strong>{" "}
                                  {formatReviewerFamilyLabel(
                                    task.contract.reviewerFamily,
                                  )}
                                </span>
                              )}
                            </div>
                            <div className={styles.sliceContractActions}>
                              {(bridgeConnected ||
                                outcomesSourceKind === "showcase") &&
                                onVerifySlice && (
                                  <button
                                    type="button"
                                    className={styles.miniCopyBtn}
                                    disabled={
                                      sliceVerifications?.[task.id]?.status ===
                                      "running"
                                    }
                                    onClick={() => onVerifySlice(task.id)}
                                  >
                                    {sliceVerifications?.[task.id]?.status ===
                                    "running"
                                      ? "Verifying…"
                                      : sliceVerifications?.[task.id]
                                            ?.status === "failed" &&
                                          outcomesSourceKind === "showcase"
                                        ? "Simulate fix & re-verify ✓"
                                        : "Verify slice"}
                                  </button>
                                )}
                              {onUpdateTaskContract && (
                                <button
                                  type="button"
                                  className={styles.miniCopyBtn}
                                  aria-expanded={editingContractId === task.id}
                                  onClick={() =>
                                    openContractEditor(task.id, task.contract)
                                  }
                                >
                                  {editingContractId === task.id
                                    ? "Cancel"
                                    : "Edit contract"}
                                </button>
                              )}
                            </div>
                          </div>

                          {editingContractId === task.id && contractDraft && (
                            <div className={styles.contractEditor}>
                              <label className={styles.contractField}>
                                <span>
                                  Allowed scope globs (comma-separated, blank =
                                  unrestricted)
                                </span>
                                <input
                                  type="text"
                                  aria-label={`Allowed scope globs for ${task.title}`}
                                  value={contractDraft.allowedGlobsText}
                                  onChange={(e) =>
                                    setContractDraft({
                                      ...contractDraft,
                                      allowedGlobsText: e.target.value,
                                      error: null,
                                    })
                                  }
                                  placeholder="e.g. packages/web/**, test/**"
                                />
                              </label>
                              <label className={styles.contractField}>
                                <span>Forbidden globs (comma-separated)</span>
                                <input
                                  type="text"
                                  aria-label={`Forbidden globs for ${task.title}`}
                                  value={contractDraft.forbiddenGlobsText}
                                  onChange={(e) =>
                                    setContractDraft({
                                      ...contractDraft,
                                      forbiddenGlobsText: e.target.value,
                                      error: null,
                                    })
                                  }
                                />
                              </label>
                              <label className={styles.contractField}>
                                <span>
                                  Executable verification commands (one per
                                  line)
                                </span>
                                <textarea
                                  rows={2}
                                  aria-label={`Verification commands for ${task.title}`}
                                  value={contractDraft.verificationCommandsText}
                                  onChange={(e) =>
                                    setContractDraft({
                                      ...contractDraft,
                                      verificationCommandsText: e.target.value,
                                      error: null,
                                    })
                                  }
                                />
                              </label>
                              <div className={styles.contractEditorBottom}>
                                <label className={styles.strictToggle}>
                                  <input
                                    type="checkbox"
                                    checked={
                                      contractDraft.allowDependencyChanges
                                    }
                                    onChange={(e) =>
                                      setContractDraft({
                                        ...contractDraft,
                                        allowDependencyChanges:
                                          e.target.checked,
                                      })
                                    }
                                  />
                                  <span>
                                    Allow package.json dependency edits
                                  </span>
                                </label>
                                <button
                                  type="button"
                                  className={styles.primaryAction}
                                  onClick={() =>
                                    saveContractDraft(index, task.contract)
                                  }
                                >
                                  Save contract
                                </button>
                              </div>
                              {contractDraft.error && (
                                <p className={styles.repoError} role="alert">
                                  {contractDraft.error}
                                </p>
                              )}
                            </div>
                          )}

                          {sliceVerifications?.[task.id]?.error && (
                            <p className={styles.repoError} role="alert">
                              {sliceVerifications[task.id]!.error}
                            </p>
                          )}

                          {sliceVerifications?.[task.id]?.report &&
                            sliceVerifications[task.id]!.report!.violations
                              .length > 0 && (
                              <ul
                                className={styles.sliceViolationList}
                                aria-label={`Conformance violations for ${task.title}`}
                              >
                                {sliceVerifications[
                                  task.id
                                ]!.report!.violations.map((v, vIdx) => (
                                  <li key={vIdx}>
                                    <code>{v.kind}</code>
                                    {v.path ? ` (${v.path})` : ""}: {v.detail}
                                  </li>
                                ))}
                              </ul>
                            )}
                        </div>
                      )}
                    </div>

                    {/* Right Zone: Model Pair Selection, Routing Rationale & Cost Telemetry */}
                    <div className={styles.taskRoutingCol}>
                      {twoOptions.length >= 2 && onUpdateTaskModel && (
                        <div
                          className={styles.modelPairGrid}
                          role="group"
                          aria-label={`Recommended model options for ${task.title}`}
                        >
                          {twoOptions.map((opt, optIdx) => {
                            const isSelected =
                              opt.candidate.model === task.model;
                            const baseOptUsd = estimateTaskUsd(
                              task,
                              opt.candidate,
                            );
                            const optUsd =
                              baseOptUsd !== null
                                ? baseOptUsd * runMultiplier
                                : null;
                            const costTag =
                              opt.candidate.billing === "local"
                                ? "$0 local"
                                : optUsd !== null
                                  ? `~$${optUsd.toFixed(4)}`
                                  : opt.candidate.billing;
                            return (
                              <button
                                key={opt.candidate.model}
                                type="button"
                                aria-pressed={isSelected}
                                className={`${styles.modelOptionCard} ${
                                  isSelected ? styles.modelOptionCardActive : ""
                                }`}
                                onClick={() =>
                                  onUpdateTaskModel(index, opt.candidate.model)
                                }
                              >
                                <div className={styles.modelOptionTop}>
                                  <span className={styles.modelOptionIdentity}>
                                    <span
                                      className={styles.modelOptionRadio}
                                      aria-hidden="true"
                                    >
                                      {isSelected ? "■" : "□"}
                                    </span>
                                    <strong>{opt.candidate.label}</strong>
                                    <span
                                      className={`${styles.modelOptionRole} ${
                                        optIdx === 0
                                          ? styles.modelOptionRolePrimary
                                          : styles.modelOptionRoleSecondary
                                      }`}
                                    >
                                      {opt.roleLabel}
                                    </span>
                                  </span>
                                  <span className={styles.modelOptionMeta}>
                                    <span
                                      className={`${styles.tierPill} ${
                                        opt.candidate.tier === "frontier"
                                          ? styles.tierFrontier
                                          : opt.candidate.tier === "balanced"
                                            ? styles.tierBalanced
                                            : styles.tierFast
                                      }`}
                                    >
                                      {opt.candidate.tier}
                                    </span>
                                    <span className={styles.modelOptionCost}>
                                      {costTag}
                                    </span>
                                  </span>
                                </div>
                                <span className={styles.modelOptionReason}>
                                  {opt.reason}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}

                      <div className={styles.taskFooter}>
                        <p>
                          <strong>
                            Why {candidate?.label ?? task.model}
                          </strong>{" "}
                          {task.why}
                        </p>
                        {task.alternatives.length > 0 && (
                          <p>
                            <strong>Fallbacks</strong>{" "}
                            {task.alternatives
                              .map((item) => {
                                const altLabel =
                                  candidates.find(
                                    (c) => c.model === item.model,
                                  )?.label ?? item.model;
                                return `${altLabel} (${item.tradeoff})`;
                              })
                              .join(" · ")}
                          </p>
                        )}
                        <p className={styles.taskTokens}>
                          <span>
                            {task.inputTokens.toLocaleString()} in /{" "}
                            {task.outputTokens.toLocaleString()} out
                          </span>
                          <span>
                            {candidate?.billing === "local" ? (
                              "$0.00 local OSS compute"
                            ) : candidate?.billing === "subscription" &&
                              taskUsd !== null ? (
                              `Included in subscription (~$${taskUsd.toFixed(4)} API eq.)`
                            ) : taskUsd !== null ? (
                              <>
                                ~${taskUsd.toFixed(4)} USD
                                {candidate?.arenaAgentRank
                                  ? ` · Agent Arena #${candidate.arenaAgentRank}`
                                  : ""}
                                {candidate?.sourceUrl ? (
                                  <>
                                    {" · "}
                                    <a
                                      href={candidate.sourceUrl}
                                      target="_blank"
                                      rel="noreferrer noopener"
                                    >
                                      Rates
                                    </a>
                                  </>
                                ) : null}
                              </>
                            ) : (
                              "Unpriced setup"
                            )}
                          </span>
                        </p>
                      </div>
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        </section>

        {/* ------------------------------------------------------------------
            04 // Security Verification & Strict Gates
            ------------------------------------------------------------------ */}
        {(strict || plan.security.length > 0) && (
          <section className={styles.specSection}>
            <div className={styles.specSectionBar}>
              <span className={styles.specSectionIndex}>04</span>
              <span className={styles.sectionEyebrow}>Security</span>
              <h3>
                {strict
                  ? "Strict security verification"
                  : "Security controls"}
              </h3>
            </div>
            {plan.security.length > 0 && (
              <div className={styles.scopeLedgerGrid}>
                {plan.security.map((item, index) => (
                  <div className={styles.planSubcard} key={index}>
                    <h4>{item.risk}</h4>
                    <p className={styles.decisionBody}>{item.control}</p>
                    <p className={styles.verifyLine}>
                      <strong>Verify</strong> {item.verification}
                    </p>
                  </div>
                ))}
              </div>
            )}
            {strict && (
              <div className={styles.strictChecklist}>
                <PlanList
                  title="Required review gates"
                  values={strictChecks}
                />
              </div>
            )}
          </section>
        )}
      </article>

      <div id="spec-handoff">
        <LocalHandoffStudio
          plan={plan}
          candidates={candidates}
          strict={strict}
          quotaMode={quotaMode}
          customArchitectureMermaid={customArchitectureMermaid}
          bridgeConnected={bridgeConnected}
          bridgeRepoName={bridgeRepoName}
          onApplyOverBridge={onApplyOverBridge}
        />
      </div>

      <div id="spec-report" className={styles.specReport}>
        <RepoPerformanceReport
          outcomes={repoOutcomes}
          sourceKind={outcomesSourceKind}
          accountEmail={accountEmail}
          branch={cloudPayload?.branch ?? null}
          commitSha={cloudPayload?.commitSha ?? null}
          usageTotals={cloudPayload?.usageTotals ?? null}
          verification={cloudPayload?.verification ?? null}
          driftReport={driftReport}
          candidates={candidates}
          plannedTotalTokens={plan.tasks.reduce(
            (sum, task) => sum + task.inputTokens + task.outputTokens,
            0,
          )}
          onOpenRepoMenu={onOpenRepoMenu}
          onClearOutcomes={onClearOutcomes}
          onLoadSampleReport={onLoadSampleReport}
        />
      </div>
    </div>
  );
}

function PlanList({
  title,
  values,
  compact = false,
}: {
  title: string;
  values: string[];
  compact?: boolean;
}) {
  if (!values.length) return null;
  return (
    <div className={compact ? styles.planMiniList : styles.planSubcard}>
      <h4>{title}</h4>
      <ul>
        {values.map((value, index) => (
          <li key={index}>{value}</li>
        ))}
      </ul>
    </div>
  );
}

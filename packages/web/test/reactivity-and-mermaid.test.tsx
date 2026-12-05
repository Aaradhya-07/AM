// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BetaPrompt } from "../app/beta/prompt";
import { Planner } from "../app/plan/planner";
import { loadSavedThreads } from "../lib/beta-history";
import {
  buildExecutionDagMermaid,
  buildSystemArchitectureMermaid,
  computeExecutionWaves,
  extractFlowsFromMermaid,
  layoutMermaidGraph,
  parseMermaidFlowchart,
} from "../lib/plan-mermaid";
import type { RepoOutcomesSummary } from "../lib/outcome-priors";
import type { GeneratedPlan } from "../lib/planner";
import type { RoutableCandidate } from "../lib/routing-types";

const sampleCandidates: RoutableCandidate[] = [
  {
    model: "claude-opus-5-5",
    label: "Claude Opus 5.5",
    provider: "Anthropic",
    tier: "frontier",
    billing: "api",
    inputUsdPerMillion: 4,
    outputUsdPerMillion: 20,
    sourceUrl: "https://platform.claude.com/docs/en/about-claude/pricing",
    arenaAgentRank: 1,
    arenaCodingScore: 1550,
    catalogDate: "2026-10-27",
    strengths: "Top frontier model for tricky invariants.",
  },
  {
    model: "claude-sonnet-5-5",
    label: "Claude Sonnet 5.5",
    provider: "Anthropic",
    tier: "balanced",
    billing: "api",
    inputUsdPerMillion: 2,
    outputUsdPerMillion: 10,
    sourceUrl: "https://platform.claude.com/docs/en/about-claude/pricing",
    arenaAgentRank: 2,
    arenaCodingScore: 1510,
    catalogDate: "2026-10-27",
    strengths: "Balanced multi-file coding workhorse.",
  },
  {
    model: "claude-haiku-5-5",
    label: "Claude Haiku 5.5",
    provider: "Anthropic",
    tier: "fast",
    billing: "api",
    inputUsdPerMillion: 0.1,
    outputUsdPerMillion: 0.5,
    sourceUrl: "https://platform.claude.com/docs/en/models/haiku-5-5/overview",
    arenaAgentRank: null,
    arenaCodingScore: null,
    catalogDate: "2026-10-27",
    strengths: "Fast low-cost tier for bounded schemas.",
  },
];

const samplePlan: GeneratedPlan = {
  title: "Realtime Webhook Pipeline",
  goal: "Ingest signed webhooks idempotently and dispatch worker jobs.",
  users: "Platform engineers",
  projectScale: "multi_feature",
  scope: ["HMAC signature check", "Idempotent event table", "Worker dispatch"],
  nonGoals: ["UI analytics dashboard"],
  assumptions: ["Webhook payloads carry X-Event-Id"],
  questions: [],
  architecture: [
    {
      title: "Event deduplication store",
      decision: "Enforce UNIQUE(event_id) in Postgres before enqueueing.",
      why: "Guarantees atomic deduplication across multi-instance receivers.",
      alternative: "Redis TTL key check before insert.",
      tradeoff: "Redis eviction or failover can permit duplicate deliveries.",
    },
  ],
  flows: [
    {
      from: "Webhook Gateway",
      to: "Ingestion API",
      data: "Signed JSON event",
      boundary: "HMAC-SHA256 verification",
    },
  ],
  tasks: [
    {
      id: "event-schema",
      title: "Create webhook_events schema",
      outcome: "Postgres table stores unique event IDs.",
      dependsOn: [],
      kind: "schema_types",
      complexity: "low",
      acceptance: ["Duplicate event_id insert conflicts cleanly."],
      checks: ["pnpm test:schema"],
      model: "claude-haiku-5-5",
      why: "Original Haiku schema reasoning from planner.",
      alternatives: [
        {
          model: "claude-sonnet-5-5",
          tradeoff: "Step up if migration includes backfill scripts.",
        },
      ],
      inputTokens: 20_000,
      outputTokens: 4_000,
      estimateBasis: "Migration + schema test.",
      contract: {
        allowedGlobs: ["packages/db/**"],
        forbiddenGlobs: [".env", ".env.*"],
        verificationCommands: ["pnpm test:schema"],
        allowDependencyChanges: false,
        expectedBoundaries: ["HMAC-SHA256 verification"],
        reviewerFamily: "openai",
      },
    },
    {
      id: "hmac-verifier",
      title: "Implement constant-time HMAC middleware",
      outcome: "Rejects tampered payloads before DB touch.",
      dependsOn: [],
      kind: "auth_security",
      complexity: "high",
      acceptance: ["Invalid signatures return 401."],
      checks: ["pnpm test:auth"],
      model: "claude-opus-5-5",
      why: "Original Opus security reasoning from planner.",
      alternatives: [
        {
          model: "claude-sonnet-5-5",
          tradeoff: "Balanced alternative once test vectors are locked.",
        },
      ],
      inputTokens: 30_000,
      outputTokens: 6_000,
      estimateBasis: "Auth middleware + negative tests.",
      contract: {
        allowedGlobs: ["packages/api/**"],
        forbiddenGlobs: [".env", ".env.*"],
        verificationCommands: ["pnpm test:auth"],
        allowDependencyChanges: false,
        expectedBoundaries: ["HMAC-SHA256 verification"],
        reviewerFamily: "openai",
      },
    },
    {
      id: "worker-dispatch",
      title: "Wire transactional outbox worker",
      outcome: "Dispatches verified events after commit.",
      dependsOn: ["event-schema", "hmac-verifier"],
      kind: "feature_integration",
      complexity: "medium",
      acceptance: ["Events process exactly once."],
      checks: ["pnpm test:worker"],
      model: "claude-sonnet-5-5",
      why: "Original Sonnet integration reasoning.",
      alternatives: [
        {
          model: "claude-opus-5-5",
          tradeoff: "Frontier step-up for tricky outbox lock contention.",
        },
      ],
      inputTokens: 25_000,
      outputTokens: 5_000,
      estimateBasis: "Outbox worker + integration suite.",
    },
  ],
  security: [],
};

function setNativeValue(
  element: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement,
  value: string,
) {
  const proto = Object.getPrototypeOf(element);
  const descriptor = Object.getOwnPropertyDescriptor(proto, "value");
  descriptor?.set?.call(element, value);
  element.dispatchEvent(new Event("input", { bubbles: true }));
  element.dispatchEvent(new Event("change", { bubbles: true }));
}

function attachFilesToInput(input: HTMLInputElement, files: File[]) {
  Object.defineProperty(input, "files", {
    configurable: true,
    value: files,
  });
  input.dispatchEvent(new Event("change", { bubbles: true }));
}

async function flushAsync() {
  await new Promise((resolve) => setTimeout(resolve, 25));
  for (let i = 0; i < 6; i += 1) {
    await Promise.resolve();
  }
}

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.get(key) ?? null;
    },
    key(index: number) {
      return [...map.keys()][index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, String(value));
    },
  };
}

beforeEach(() => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  Object.defineProperty(window, "localStorage", {
    configurable: true,
    writable: true,
    value: createMemoryStorage(),
  });
  Object.defineProperty(window, "sessionStorage", {
    configurable: true,
    writable: true,
    value: createMemoryStorage(),
  });
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: vi.fn().mockReturnValue({
      matches: true,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }),
  });
  Element.prototype.scrollIntoView = vi.fn();
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText: vi.fn().mockResolvedValue(undefined) },
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

describe("Dynamic UI reactivity, Editable Mermaid Studio & What-If Simulator", () => {
  it("generates, parses, lays out, and round-trips System Architecture and Execution Wave Mermaid diagrams", () => {
    const archMmd = buildSystemArchitectureMermaid(samplePlan);
    expect(archMmd).toContain("flowchart LR");
    expect(archMmd).toContain("subgraph");
    expect(archMmd).toContain("Signed JSON event · HMAC-SHA256 verification");

    const parsedArch = parseMermaidFlowchart(archMmd);
    expect(parsedArch.diagnostics).toHaveLength(0);
    expect(parsedArch.direction).toBe("LR");
    expect(parsedArch.edges).toHaveLength(1);

    const extracted = extractFlowsFromMermaid(parsedArch);
    expect(extracted).toEqual([
      {
        from: "Webhook Gateway",
        to: "Ingestion API",
        data: "Signed JSON event",
        boundary: "HMAC-SHA256 verification",
      },
    ]);

    const waveSummary = computeExecutionWaves(samplePlan.tasks);
    expect(waveSummary.waves).toHaveLength(2);
    expect(waveSummary.maxParallelism).toBe(2);

    const dagMmd = buildExecutionDagMermaid(samplePlan, sampleCandidates);
    expect(dagMmd).toContain("flowchart TD");
    expect(dagMmd).toContain("Wave 1 · 2 Parallel Slices");
    expect(dagMmd).toContain("Wave 2");

    const parsedDag = parseMermaidFlowchart(dagMmd);
    expect(parsedDag.diagnostics).toHaveLength(0);
    const dagLayout = layoutMermaidGraph(parsedDag);
    expect(dagLayout.nodes).toHaveLength(3);
    expect(dagLayout.edges).toHaveLength(2);

    // Invalid Mermaid surfaces line-level diagnostics cleanly
    const broken = parseMermaidFlowchart("subgraph orphan\n  a --> b");
    expect(broken.diagnostics.length).toBeGreaterThanOrEqual(2);
  });

  it("updates model reasoning, fallback tradeoffs, swapped ADR why/tradeoff, contract checks, Cursor .mdc, What-If simulator, and two-way Mermaid sync live", async () => {
    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (url === "/api/plan/models") {
        return Promise.resolve(
          new Response(JSON.stringify({ configured: true, models: [] }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        );
      }
      return Promise.resolve(
        new Response(
          JSON.stringify({
            mode: "plan",
            reply: "Prepared webhook pipeline.",
            plan: samplePlan,
            candidates: sampleCandidates,
            catalogDate: "2026-10-27",
            strict: false,
            request: { idea: "Webhook pipeline", context: "" },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);

    await act(async () => {
      root.render(
        <BetaPrompt
          configured
          selfHostedModels={[
            {
              id: "qwen3-coder-30b-a3b",
              label: "Qwen 3 Coder 30B",
              status: "loaded",
            },
          ]}
        />,
      );
    });

    const textarea = host.querySelector("textarea")!;
    await act(async () => {
      setNativeValue(textarea, "Build a realtime webhook pipeline.");
    });
    await act(async () => {
      textarea
        .closest("form")!
        .dispatchEvent(
          new Event("submit", { bubbles: true, cancelable: true }),
        );
    });

    expect(host.textContent).toContain("Original Haiku schema reasoning");
    expect(host.textContent).toContain("2x parallel ready");

    // 1. Switch Task 1 model from Haiku -> Opus: reasoning & fallbacks MUST update dynamically!
    const task1Select = host.querySelector(
      'select[aria-label="Model for Create webhook_events schema"]',
    ) as HTMLSelectElement;
    await act(async () => {
      setNativeValue(task1Select, "claude-opus-5-5");
    });

    expect(host.textContent).not.toContain("Original Haiku schema reasoning");
    expect(host.textContent).toContain(
      "Claude Opus 5.5 brings frontier reasoning",
    );

    // Switching back to original model restores original planner reasoning losslessly
    await act(async () => {
      setNativeValue(task1Select, "claude-haiku-5-5");
    });
    expect(host.textContent).toContain("Original Haiku schema reasoning");

    // 2. Swap Architecture Decision: BOTH `Why` and `Tradeoff` flip dynamically, and revert on second click!
    const swapBtn = Array.from(host.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("Swap with alternative"),
    )!;
    await act(async () => {
      swapBtn.click();
    });
    expect(host.textContent).toContain(
      "Swapped to favor Redis TTL key check before insert",
    );
    expect(host.textContent).not.toContain(
      "WhyGuarantees atomic deduplication across multi-instance receivers.",
    );

    // Click Swap again -> restores exact original decision, why, and tradeoff
    await act(async () => {
      swapBtn.click();
    });
    expect(host.textContent).toContain(
      "Guarantees atomic deduplication across multi-instance receivers.",
    );

    // 3. Edit Slice Contract -> updates `Verification checks` list AND Cursor `.mdc` tab!
    const editContractBtns = Array.from(host.querySelectorAll("button")).filter(
      (b) => b.textContent?.trim() === "Edit contract",
    );
    await act(async () => {
      editContractBtns[0]!.click();
    });
    const verifyCmdTextarea = host.querySelector(
      'textarea[aria-label="Verification commands for Create webhook_events schema"]',
    ) as HTMLTextAreaElement;
    await act(async () => {
      setNativeValue(
        verifyCmdTextarea,
        "pnpm --filter db typecheck\npnpm --filter db test",
      );
    });
    const saveContractBtn = Array.from(host.querySelectorAll("button")).find(
      (b) => b.textContent?.trim() === "Save contract",
    )!;
    await act(async () => {
      saveContractBtn.click();
    });

    expect(host.textContent).toContain("pnpm --filter db typecheck");
    const cursorTab = Array.from(host.querySelectorAll('[role="tab"]')).find(
      (b) => b.textContent?.trim() === "Cursor",
    ) as HTMLButtonElement;
    await act(async () => {
      cursorTab.click();
    });
    const cursorCode = host.querySelector("pre code")?.textContent ?? "";
    expect(cursorCode).toContain("pnpm --filter db typecheck");
    expect(cursorCode).toContain("packages/db/**");

    // 4. Editable Mermaid Studio two-way sync -> updates `plan.flows` & Master Prompt (`PLAN.md`)!
    const splitBtn = Array.from(host.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("Split · Edit Mermaid"),
    )!;
    await act(async () => {
      splitBtn.click();
    });
    const mermaidInput = host.querySelector(
      'textarea[aria-label="Editable Mermaid diagram source"]',
    ) as HTMLTextAreaElement;
    expect(mermaidInput).toBeTruthy();

    const customMmd = [
      "flowchart LR",
      '  subgraph zone_client["Webhook Producers"]',
      '    stripe_edge["Stripe Edge"]',
      "  end",
      '  subgraph zone_app["Verified Server"]',
      '    ingest_worker["Queue Ingestion Worker"]',
      "  end",
      '  stripe_edge -->|"Signed Stripe Event · mTLS + HMAC"| ingest_worker',
    ].join("\n");

    await act(async () => {
      setNativeValue(mermaidInput, customMmd);
    });
    const applyMmdBtn = Array.from(host.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("Apply Mermaid to plan"),
    )!;
    expect(applyMmdBtn.disabled).toBe(false);
    await act(async () => {
      applyMmdBtn.click();
    });

    expect(host.textContent).toContain("Custom Mermaid synced");
    expect(host.textContent).toContain("Stripe Edge");
    expect(host.textContent).toContain("Queue Ingestion Worker");
    expect(host.textContent).toContain("mTLS + HMAC");

    // Master prompt tab embeds the synced Mermaid diagram
    const masterTab = Array.from(host.querySelectorAll('[role="tab"]')).find(
      (b) => b.textContent?.trim() === "Master prompt",
    ) as HTMLButtonElement;
    await act(async () => {
      masterTab.click();
    });
    const masterCode = host.querySelector("pre code")?.textContent ?? "";
    expect(masterCode).toContain("```mermaid");
    expect(masterCode).toContain("Queue Ingestion Worker");
    expect(masterCode).toContain("flowchart TD");

    // Diagrams (.mmd) tab exports both diagrams
    const diagramsTab = Array.from(host.querySelectorAll('[role="tab"]')).find(
      (b) => b.textContent?.trim() === "Diagrams (.mmd)",
    ) as HTMLButtonElement;
    await act(async () => {
      diagramsTab.click();
    });
    expect(host.querySelector("pre code")?.textContent).toContain(
      "Parallel Execution Wave & Model Routing DAG",
    );

    // 5. Live What-If Simulator: toggle Strict gate, 5x Team sprint, Local OSS / Cap hit, & import Outcomes!
    const simulator = host.querySelector(
      '[aria-label="What-If routing and quota simulator"]',
    )!;
    expect(simulator).toBeTruthy();

    const strictChip = Array.from(simulator.querySelectorAll("button")).find(
      (b) => b.textContent?.includes("Strict gate:"),
    )!;
    await act(async () => {
      strictChip.click();
    });
    expect(host.textContent).toContain("Strict security verification");

    const capHitChip = Array.from(simulator.querySelectorAll("button")).find(
      (b) => b.textContent?.trim() === "Cap hit",
    )!;
    await act(async () => {
      capHitChip.click();
    });
    // Under "Cap hit", frontier cloud models (Opus) are stripped and local Qwen 3 Coder 30B is promoted!
    expect(host.textContent).toContain("Qwen 3 Coder 30B (Local OSS)");

    // Importing outcomes-summary.json after plan generation immediately adds Proven badge!
    const outcomesInput = host.querySelector(
      'input[aria-label="Import anvilmark outcomes summary JSON"]',
    ) as HTMLInputElement;
    const outcomesPayload: RepoOutcomesSummary = {
      schemaVersion: "anvilmark.outcomes-summary.v1",
      generatedAt: "2026-11-30T10:00:00.000Z",
      repoName: "webhook-repo",
      totalRecordedRuns: 12,
      models: [
        {
          model: "qwen3-coder-30b-a3b",
          provider: "am-server",
          attempts: 12,
          acceptedFirstPass: 11,
          acceptedAfterRetry: 1,
          rejected: 0,
          meanRetries: 0.08,
          meanReworkRatio: 0.05,
          meanInputTokens: 15000,
          meanOutputTokens: 3000,
          observedUsdPerAccepted: 0,
          lastObservedAt: "2026-11-30T09:55:00.000Z",
        },
      ],
    };
    const outcomesFile = new File(
      [JSON.stringify(outcomesPayload)],
      "outcomes-summary.json",
      { type: "application/json" },
    );
    await act(async () => {
      attachFilesToInput(outcomesInput, [outcomesFile]);
      await flushAsync();
    });
    expect(host.textContent).toContain("Proven: 92% 1st-pass (12)");

    // Still only 1 LLM round-trip for the whole interactive session!
    expect(
      fetchMock.mock.calls.filter((c) => c[0] === "/api/beta/turn"),
    ).toHaveLength(1);
    expect(loadSavedThreads()[0]?.entries.length).toBeGreaterThan(0);

    await act(async () => root.unmount());
  });

  it("keeps local-first prompt and slice model reasoning reactive in /plan", async () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);

    await act(async () => {
      root.render(<Planner configured={false} serverGemini />);
    });

    const ideaArea = host.querySelector("#idea") as HTMLTextAreaElement;
    await act(async () => {
      setNativeValue(ideaArea, "Initial CSV import deduplication idea.");
    });

    const prepareBtn = Array.from(host.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("Prepare a local-first prompt"),
    )!;
    await act(async () => {
      prepareBtn.click();
    });

    const localPromptArea = host.querySelector(
      'textarea[aria-label="Local-first handoff prompt"]',
    ) as HTMLTextAreaElement;
    expect(localPromptArea.value).toContain(
      "Initial CSV import deduplication idea.",
    );

    // Editing `idea` afterward automatically updates `localPrompt` without re-clicking!
    await act(async () => {
      setNativeValue(
        ideaArea,
        "Updated idempotent Stripe webhook handler idea.",
      );
    });
    expect(localPromptArea.value).toContain(
      "Updated idempotent Stripe webhook handler idea.",
    );

    await act(async () => root.unmount());
  });
});

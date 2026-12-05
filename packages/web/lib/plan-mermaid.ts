import type { ArchitectureDriftReport } from "./bridge-client";
import type { GeneratedPlan } from "./planner";
import { estimateTaskUsd, type RoutableCandidate } from "./routing-types";

export type DiagramKind = "architecture" | "dag";

export interface ParsedMermaidNode {
  id: string;
  label: string;
  subgraphId: string | null;
  className: string | null;
}

export interface ParsedMermaidSubgraph {
  id: string;
  label: string;
  nodeIds: string[];
}

export interface ParsedMermaidEdge {
  from: string;
  to: string;
  label: string;
  style: "solid" | "dashed" | "thick";
}

export interface MermaidDiagnostic {
  line: number;
  message: string;
}

export interface ParsedMermaidGraph {
  direction: "LR" | "TD";
  nodes: ParsedMermaidNode[];
  subgraphs: ParsedMermaidSubgraph[];
  edges: ParsedMermaidEdge[];
  diagnostics: MermaidDiagnostic[];
}

export interface PositionedNode extends ParsedMermaidNode {
  x: number;
  y: number;
  width: number;
  height: number;
  layer: number;
  row: number;
}

export interface PositionedSubgraph {
  id: string;
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PositionedEdge {
  index: number;
  from: string;
  to: string;
  label: string;
  style: "solid" | "dashed" | "thick";
  pathD: string;
  labelX: number;
  labelY: number;
}

export interface MermaidLayoutResult {
  direction: "LR" | "TD";
  width: number;
  height: number;
  nodes: PositionedNode[];
  subgraphs: PositionedSubgraph[];
  edges: PositionedEdge[];
}

export interface ExecutionWaveSummary {
  waves: Array<{
    waveNumber: number;
    tasks: GeneratedPlan["tasks"];
  }>;
  maxParallelism: number;
  waveByTaskId: Map<string, number>;
}

function sanitizeMermaidText(value: string): string {
  return value
    .replace(/"/g, "'")
    .replace(/[\r\n]+/g, " ")
    .replace(/[[\]{}|<>]/g, (ch) => {
      if (ch === "[") return "(";
      if (ch === "]") return ")";
      if (ch === "{") return "(";
      if (ch === "}") return ")";
      if (ch === "|") return "/";
      return "";
    })
    .replace(/\s+/g, " ")
    .trim();
}

export function toMermaidNodeId(label: string, fallbackIndex = 0): string {
  const base = label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 32);
  const safe = base || `node_${fallbackIndex + 1}`;
  const reserved = new Set([
    "end",
    "subgraph",
    "graph",
    "flowchart",
    "class",
    "classdef",
    "style",
    "click",
    "direction",
  ]);
  if (reserved.has(safe) || /^[0-9]/.test(safe)) {
    return `n_${safe}`;
  }
  return safe;
}

type BoundaryZone = "client" | "app" | "data" | "external";

const ZONE_META: Readonly<Record<BoundaryZone, { id: string; title: string }>> =
  {
    client: { id: "zone_client", title: "Client & Edge Surface" },
    app: { id: "zone_app", title: "Application & Server Boundary" },
    data: { id: "zone_data", title: "Data & Persistence" },
    external: { id: "zone_external", title: "External & AI Services" },
  };

function classifyNodeZone(
  nodeName: string,
  isSourceOnly: boolean,
  isTargetOnly: boolean,
): BoundaryZone {
  const lower = nodeName.toLowerCase();
  if (
    /\b(postgres|sqlite|supabase|redis|db|database|table|storage|s3|blob|bucket|queue|cache|ledger|index|prisma|drizzle)\b/.test(
      lower,
    )
  ) {
    return "data";
  }
  if (
    /\b(openai|anthropic|gemini|claude|stripe|webhook|provider|sdk|gateway|llm|am-server|slack|github|oauth|smtp|email)\b/.test(
      lower,
    )
  ) {
    return "external";
  }
  if (
    /\b(browser|client|ui|frontend|form|page|modal|view|upload|checkout|user|operator|cli|editor|ide|studio)\b/.test(
      lower,
    )
  ) {
    return "client";
  }
  if (
    /\b(api|route|server|handler|service|worker|daemon|bridge|auth|middleware|validator|controller|engine|importer|parser)\b/.test(
      lower,
    )
  ) {
    return "app";
  }
  if (isSourceOnly && !isTargetOnly) return "client";
  return "app";
}

function normalizeMatchToken(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9/._-]+/g, " ")
    .trim();
}

export function isFlowDrifted(
  flow: Pick<GeneratedPlan["flows"][number], "from" | "to">,
  driftReport?: ArchitectureDriftReport | null,
): boolean {
  if (!driftReport || driftReport.items.length === 0) return false;
  const fFrom = normalizeMatchToken(flow.from);
  const fTo = normalizeMatchToken(flow.to);
  return driftReport.items.some((item) => {
    const dFrom = normalizeMatchToken(item.from);
    const dTo = normalizeMatchToken(item.to);
    return (
      (dFrom && fFrom && (dFrom.includes(fFrom) || fFrom.includes(dFrom))) ||
      (dTo && fTo && (dTo.includes(fTo) || fTo.includes(dTo)))
    );
  });
}

/**
 * Generates clean, standard Mermaid `flowchart LR` source for the plan's system
 * architecture, grouping components by trust boundary and marking Drift Radar findings.
 */
export function buildSystemArchitectureMermaid(
  plan: Pick<GeneratedPlan, "title" | "architecture" | "flows">,
  driftReport?: ArchitectureDriftReport | null,
): string {
  const lines: string[] = [
    `%% AnvilMark System Architecture: ${sanitizeMermaidText(plan.title)}`,
    "flowchart LR",
  ];

  if (plan.flows.length === 0) {
    // Synthesize architecture decision pipeline when explicit data flows are empty.
    const decisions = plan.architecture.slice(0, 8);
    if (decisions.length === 0) {
      lines.push('  app_core["Application Core"]');
      return lines.join("\n");
    }
    lines.push('  subgraph zone_app["Architecture Decisions"]');
    const ids: string[] = [];
    decisions.forEach((item, idx) => {
      const nodeId = `arch_${idx + 1}_${toMermaidNodeId(item.title, idx).slice(0, 18)}`;
      ids.push(nodeId);
      const shortDecision =
        item.decision.length > 56
          ? `${item.decision.slice(0, 55)}…`
          : item.decision;
      lines.push(
        `    ${nodeId}["${sanitizeMermaidText(`${item.title}: ${shortDecision}`)}"]`,
      );
    });
    lines.push("  end");
    for (let i = 0; i < ids.length - 1; i += 1) {
      lines.push(`  ${ids[i]} -->|" Governs "| ${ids[i + 1]}`);
    }
    return lines.join("\n");
  }

  const idByLabel = new Map<string, string>();
  const usedIds = new Set<string>();
  const sources = new Set<string>();
  const targets = new Set<string>();

  const ensureId = (rawLabel: string): string => {
    const key = rawLabel.trim();
    const existing = idByLabel.get(key);
    if (existing) return existing;
    let candidate = toMermaidNodeId(key, idByLabel.size);
    let suffix = 2;
    while (usedIds.has(candidate)) {
      candidate = `${toMermaidNodeId(key, idByLabel.size)}_${suffix}`;
      suffix += 1;
    }
    usedIds.add(candidate);
    idByLabel.set(key, candidate);
    return candidate;
  };

  for (const flow of plan.flows) {
    ensureId(flow.from);
    ensureId(flow.to);
    sources.add(flow.from.trim());
    targets.add(flow.to.trim());
  }

  const byZone: Record<BoundaryZone, Array<{ id: string; label: string }>> = {
    client: [],
    app: [],
    data: [],
    external: [],
  };

  for (const [label, id] of idByLabel.entries()) {
    const zone = classifyNodeZone(
      label,
      sources.has(label) && !targets.has(label),
      targets.has(label) && !sources.has(label),
    );
    byZone[zone].push({ id, label });
  }

  for (const zoneKey of [
    "client",
    "app",
    "data",
    "external",
  ] as BoundaryZone[]) {
    const members = byZone[zoneKey];
    if (members.length === 0) continue;
    const meta = ZONE_META[zoneKey];
    lines.push(`  subgraph ${meta.id}["${meta.title}"]`);
    for (const member of members) {
      lines.push(`    ${member.id}["${sanitizeMermaidText(member.label)}"]`);
    }
    lines.push("  end");
  }

  const driftedNodeIds = new Set<string>();
  for (const flow of plan.flows) {
    const fromId = ensureId(flow.from);
    const toId = ensureId(flow.to);
    const drifted = isFlowDrifted(flow, driftReport);
    if (drifted) {
      driftedNodeIds.add(fromId);
      driftedNodeIds.add(toId);
    }
    const cleanData = sanitizeMermaidText(flow.data);
    const cleanBoundary = sanitizeMermaidText(flow.boundary);
    const prefix = drifted ? "DRIFT · " : "";
    const edgeLabel = cleanBoundary
      ? `${prefix}${cleanData} · ${cleanBoundary}`
      : `${prefix}${cleanData}`;
    const arrow = drifted ? "-.->" : "-->";
    lines.push(`  ${fromId} ${arrow}|"${edgeLabel}"| ${toId}`);
  }

  if (driftedNodeIds.size > 0) {
    lines.push("  classDef drifted stroke:#e57373,stroke-width:2px");
    lines.push(`  class ${[...driftedNodeIds].join(",")} drifted`);
  }

  return lines.join("\n");
}

/**
 * Computes topological parallel execution waves across `plan.tasks` so independent
 * vertical slices are grouped into concurrent execution waves.
 */
export function computeExecutionWaves(
  tasks: readonly GeneratedPlan["tasks"][number][],
): ExecutionWaveSummary {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const waveByTaskId = new Map<string, number>();
  const visiting = new Set<string>();

  const resolveWave = (taskId: string): number => {
    const cached = waveByTaskId.get(taskId);
    if (cached !== undefined) return cached;
    if (visiting.has(taskId)) return 1;
    visiting.add(taskId);
    const task = byId.get(taskId);
    let maxDepWave = 0;
    if (task) {
      for (const depId of task.dependsOn) {
        if (byId.has(depId)) {
          maxDepWave = Math.max(maxDepWave, resolveWave(depId));
        }
      }
    }
    visiting.delete(taskId);
    const wave = maxDepWave + 1;
    waveByTaskId.set(taskId, wave);
    return wave;
  };

  for (const task of tasks) {
    resolveWave(task.id);
  }

  const grouped = new Map<number, GeneratedPlan["tasks"]>();
  for (const task of tasks) {
    const wave = waveByTaskId.get(task.id) ?? 1;
    const list = grouped.get(wave) ?? [];
    list.push(task);
    grouped.set(wave, list);
  }

  const waves = [...grouped.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([waveNumber, waveTasks]) => ({
      waveNumber,
      tasks: waveTasks,
    }));

  const maxParallelism = waves.reduce(
    (max, w) => Math.max(max, w.tasks.length),
    0,
  );

  return { waves, maxParallelism, waveByTaskId };
}

/**
 * Generates clean Mermaid `flowchart TD` source for the plan's parallel execution
 * wave DAG, annotated with each slice's routed model, tier, and estimated cost.
 */
export function buildExecutionDagMermaid(
  plan: Pick<GeneratedPlan, "title" | "tasks">,
  candidates: readonly RoutableCandidate[],
): string {
  const lines: string[] = [
    `%% AnvilMark Execution Wave & Model Routing DAG: ${sanitizeMermaidText(plan.title)}`,
    "flowchart TD",
  ];

  const { waves } = computeExecutionWaves(plan.tasks);
  const indexById = new Map(plan.tasks.map((t, idx) => [t.id, idx]));
  const nodeIdByTaskId = new Map<string, string>();
  const classBucket: Record<
    "frontier" | "balanced" | "fast" | "local",
    string[]
  > = {
    frontier: [],
    balanced: [],
    fast: [],
    local: [],
  };

  for (const wave of waves) {
    const waveLabel =
      wave.tasks.length > 1
        ? `Wave ${wave.waveNumber} · ${wave.tasks.length} Parallel Slices`
        : `Wave ${wave.waveNumber}`;
    lines.push(`  subgraph wave_${wave.waveNumber}["${waveLabel}"]`);
    for (const task of wave.tasks) {
      const idx = indexById.get(task.id) ?? 0;
      const nodeId = `slice_${String(idx + 1).padStart(2, "0")}_${toMermaidNodeId(task.id, idx).slice(0, 20)}`;
      nodeIdByTaskId.set(task.id, nodeId);

      const cand = candidates.find((c) => c.model === task.model);
      const usd = cand ? estimateTaskUsd(task, cand) : null;
      const costTag =
        cand?.billing === "local"
          ? "$0 local"
          : usd !== null
            ? `~$${usd.toFixed(3)}`
            : cand?.tier ?? "routed";
      const shortTitle =
        task.title.length > 44 ? `${task.title.slice(0, 43)}…` : task.title;
      const label = sanitizeMermaidText(
        `${String(idx + 1).padStart(2, "0")} · ${shortTitle} · ${task.model} (${costTag})`,
      );
      lines.push(`    ${nodeId}["${label}"]`);

      const bucketKey =
        cand?.billing === "local" ? "local" : (cand?.tier ?? "balanced");
      classBucket[bucketKey].push(nodeId);
    }
    lines.push("  end");
  }

  for (const task of plan.tasks) {
    const toNode = nodeIdByTaskId.get(task.id);
    if (!toNode) continue;
    for (const depId of task.dependsOn) {
      const fromNode = nodeIdByTaskId.get(depId);
      if (fromNode) {
        lines.push(`  ${fromNode} --> ${toNode}`);
      }
    }
  }

  lines.push(
    "  classDef frontier stroke:#f3c8a6,stroke-width:2px",
    "  classDef balanced stroke:#9bb8ff,stroke-width:1.6px",
    "  classDef fast stroke:#9ce0b6,stroke-width:1.6px",
    "  classDef local stroke:#eac6a6,stroke-dasharray:4 2",
  );
  for (const key of ["frontier", "balanced", "fast", "local"] as const) {
    if (classBucket[key].length > 0) {
      lines.push(`  class ${classBucket[key].join(",")} ${key}`);
    }
  }

  return lines.join("\n");
}

function parseNodeToken(raw: string): { id: string; label: string | null } | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Match id["label"], id("label"), id(["label"]), id[("label")], id{"label"}, id[label], id(label)
  const match =
    /^([A-Za-z0-9_.-]+)\s*(?:\(\[\s*"?([^"\]]*?)"?\s*\]\)|\[\(\s*"?([^")]*?)"?\s*\)\]|\[\s*"([^"]*)"\s*\]|\(\s*"([^"]*)"\s*\)|\{\s*"([^"]*)"\s*\}|\[\s*([^\]]+)\s*\]|\(\s*([^)]+)\s*\)|\{\s*([^}]+)\s*\})?$/.exec(
      trimmed,
    );
  if (!match) return null;
  const id = match[1]!;
  const extracted =
    match[2] ??
    match[3] ??
    match[4] ??
    match[5] ??
    match[6] ??
    match[7] ??
    match[8] ??
    match[9] ??
    null;
  return {
    id,
    label: extracted !== null ? extracted.trim() : null,
  };
}

function parseEdgeLine(line: string): {
  leftRaw: string;
  rightRaw: string;
  label: string;
  style: "solid" | "dashed" | "thick";
} | null {
  // 1. Pipe-labeled arrows: A -->|"label"| B, A -.->|label| B, A ==>|"label"| B
  const pipeMatch =
    /^(.+?)\s*(-\.->|==>|-->|---|-\.-)\s*\|\s*"?([^"|]*?)"?\s*\|\s*(.+)$/.exec(
      line,
    );
  if (pipeMatch) {
    const arrow = pipeMatch[2]!;
    return {
      leftRaw: pipeMatch[1]!.trim(),
      rightRaw: pipeMatch[4]!.trim(),
      label: pipeMatch[3]!.trim(),
      style:
        arrow === "-.->" || arrow === "-.-"
          ? "dashed"
          : arrow === "==>"
            ? "thick"
            : "solid",
    };
  }

  // 2. Inline-labeled arrows: A -- "label" --> B, A -. "label" .-> B, A == "label" ==> B
  const midLabelMatch =
    /^(.+?)\s*(?:--\s*"?([^"-][^"]*?)"?\s*-->|-\.\s*"?([^".][^"]*?)"?\s*\.->|==\s*"?([^"=][^"]*?)"?\s*==>)\s*(.+)$/.exec(
      line,
    );
  if (midLabelMatch) {
    const label = (
      midLabelMatch[2] ??
      midLabelMatch[3] ??
      midLabelMatch[4] ??
      ""
    ).trim();
    const style =
      midLabelMatch[3] !== undefined
        ? "dashed"
        : midLabelMatch[4] !== undefined
          ? "thick"
          : "solid";
    return {
      leftRaw: midLabelMatch[1]!.trim(),
      rightRaw: midLabelMatch[5]!.trim(),
      label,
      style,
    };
  }

  // 3. Unlabeled arrows: A --> B, A -.-> B, A ==> B
  const plainMatch = /^(.+?)\s*(-\.->|==>|-->|---)\s*(.+)$/.exec(line);
  if (plainMatch) {
    const arrow = plainMatch[2]!;
    return {
      leftRaw: plainMatch[1]!.trim(),
      rightRaw: plainMatch[3]!.trim(),
      label: "",
      style:
        arrow === "-.->" ? "dashed" : arrow === "==>" ? "thick" : "solid",
    };
  }

  return null;
}

/**
 * Parses Mermaid `flowchart` / `graph` syntax into nodes, subgraphs, directed edges,
 * and line-level syntax diagnostics.
 */
export function parseMermaidFlowchart(source: string): ParsedMermaidGraph {
  let direction: "LR" | "TD" = "LR";
  const nodesById = new Map<string, ParsedMermaidNode>();
  const subgraphs: ParsedMermaidSubgraph[] = [];
  const edges: ParsedMermaidEdge[] = [];
  const diagnostics: MermaidDiagnostic[] = [];
  const subgraphStack: ParsedMermaidSubgraph[] = [];

  const ensureNode = (
    id: string,
    explicitLabel: string | null,
    subgraphId: string | null,
  ): ParsedMermaidNode => {
    const existing = nodesById.get(id);
    if (existing) {
      if (explicitLabel && (existing.label === existing.id || explicitLabel !== id)) {
        existing.label = explicitLabel;
      }
      if (!existing.subgraphId && subgraphId) {
        existing.subgraphId = subgraphId;
      }
      return existing;
    }
    const created: ParsedMermaidNode = {
      id,
      label: explicitLabel || id.replace(/_/g, " "),
      subgraphId,
      className: null,
    };
    nodesById.set(id, created);
    return created;
  };

  const rawLines = source.split(/\r?\n/);
  let sawHeader = false;

  rawLines.forEach((rawLine, idx) => {
    const lineNum = idx + 1;
    const line = rawLine.trim().replace(/;$/, "").trim();
    if (!line || line.startsWith("%%")) return;

    const headerMatch = /^(?:flowchart|graph)\s+(LR|RL|TD|TB|BT)\b/i.exec(line);
    if (headerMatch) {
      sawHeader = true;
      const dir = headerMatch[1]!.toUpperCase();
      direction = dir === "TD" || dir === "TB" || dir === "BT" ? "TD" : "LR";
      return;
    }

    if (/^direction\s+(LR|RL|TD|TB)\b/i.test(line)) {
      return;
    }

    if (/^subgraph\b/i.test(line)) {
      const rest = line.replace(/^subgraph\s+/i, "").trim();
      const bracketMatch =
        /^([A-Za-z0-9_.-]+)\s*\[\s*"?([^"\]]*)"?\s*\]$/.exec(rest);
      const quotedMatch = /^"([^"]+)"$/.exec(rest);
      let sgId: string;
      let sgLabel: string;
      if (bracketMatch) {
        sgId = bracketMatch[1]!;
        sgLabel = bracketMatch[2]!.trim() || sgId;
      } else if (quotedMatch) {
        sgLabel = quotedMatch[1]!.trim();
        sgId = toMermaidNodeId(sgLabel, subgraphs.length);
      } else {
        sgLabel = rest || `Group ${subgraphs.length + 1}`;
        sgId = toMermaidNodeId(sgLabel, subgraphs.length);
      }
      const sg: ParsedMermaidSubgraph = {
        id: sgId,
        label: sgLabel,
        nodeIds: [],
      };
      subgraphs.push(sg);
      subgraphStack.push(sg);
      return;
    }

    if (/^end$/i.test(line)) {
      if (subgraphStack.length === 0) {
        diagnostics.push({
          line: lineNum,
          message: "Unexpected `end` without an open `subgraph`.",
        });
      } else {
        subgraphStack.pop();
      }
      return;
    }

    if (/^(?:classDef|style|linkStyle|click)\b/i.test(line)) {
      return;
    }

    const classAssignMatch = /^class\s+([A-Za-z0-9_,.\s-]+?)\s+([A-Za-z0-9_-]+)$/.exec(
      line,
    );
    if (classAssignMatch) {
      const targetIds = classAssignMatch[1]!
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const className = classAssignMatch[2]!;
      for (const id of targetIds) {
        const found = nodesById.get(id);
        if (found) found.className = className;
      }
      return;
    }

    const activeSg = subgraphStack[subgraphStack.length - 1] ?? null;
    const edgeParsed = parseEdgeLine(line);
    if (edgeParsed) {
      const leftNode = parseNodeToken(edgeParsed.leftRaw);
      const rightNode = parseNodeToken(edgeParsed.rightRaw);
      if (!leftNode || !rightNode) {
        diagnostics.push({
          line: lineNum,
          message:
            'Could not parse node IDs on edge. Use `fromId["Label"] -->|"Data · Boundary"| toId["Label"]`.',
        });
        return;
      }
      const n1 = ensureNode(leftNode.id, leftNode.label, activeSg?.id ?? null);
      const n2 = ensureNode(
        rightNode.id,
        rightNode.label,
        activeSg?.id ?? null,
      );
      if (activeSg && !activeSg.nodeIds.includes(n1.id)) {
        activeSg.nodeIds.push(n1.id);
      }
      if (activeSg && !activeSg.nodeIds.includes(n2.id)) {
        activeSg.nodeIds.push(n2.id);
      }
      edges.push({
        from: n1.id,
        to: n2.id,
        label: edgeParsed.label,
        style: edgeParsed.style,
      });
      return;
    }

    const standaloneNode = parseNodeToken(line);
    if (standaloneNode) {
      const n = ensureNode(
        standaloneNode.id,
        standaloneNode.label,
        activeSg?.id ?? null,
      );
      if (activeSg && !activeSg.nodeIds.includes(n.id)) {
        activeSg.nodeIds.push(n.id);
      }
      return;
    }

    diagnostics.push({
      line: lineNum,
      message: `Unrecognized Mermaid statement: "${line.slice(0, 60)}"`,
    });
  });

  if (!sawHeader && source.trim().length > 0) {
    diagnostics.push({
      line: 1,
      message:
        "Missing Mermaid header (`flowchart LR` or `flowchart TD`) on first statement.",
    });
  }

  if (subgraphStack.length > 0) {
    diagnostics.push({
      line: rawLines.length,
      message: `Unclosed \`subgraph "${subgraphStack[subgraphStack.length - 1]!.label}"\` — add \`end\`.`,
    });
  }

  return {
    direction,
    nodes: [...nodesById.values()],
    subgraphs,
    edges,
    diagnostics,
  };
}

/**
 * Converts a parsed Mermaid architecture graph back into `GeneratedPlan["flows"]`
 * for live two-way sync when the user edits Mermaid syntax directly.
 */
export function extractFlowsFromMermaid(
  parsed: ParsedMermaidGraph,
): GeneratedPlan["flows"] {
  const nodeById = new Map(parsed.nodes.map((n) => [n.id, n]));
  const sgById = new Map(parsed.subgraphs.map((sg) => [sg.id, sg]));

  return parsed.edges.slice(0, 14).map((edge) => {
    const fromNode = nodeById.get(edge.from);
    const toNode = nodeById.get(edge.to);
    const fromLabel = (fromNode?.label ?? edge.from).trim() || edge.from;
    const toLabel = (toNode?.label ?? edge.to).trim() || edge.to;

    const rawEdgeLabel = edge.label.replace(/^DRIFT\s*·\s*/i, "").trim();
    let data = "Component call";
    let boundary = "Declared architecture boundary";

    if (rawEdgeLabel) {
      const sepParts = rawEdgeLabel.split(/\s*·\s*/);
      if (sepParts.length >= 2) {
        data = sepParts[0]!.trim() || data;
        boundary = sepParts.slice(1).join(" · ").trim() || boundary;
      } else {
        const parenMatch = /^(.+?)\s*\(([^()]+)\)$/.exec(rawEdgeLabel);
        if (parenMatch) {
          data = parenMatch[1]!.trim() || data;
          boundary = parenMatch[2]!.trim() || boundary;
        } else {
          data = rawEdgeLabel;
          const targetSg = toNode?.subgraphId
            ? sgById.get(toNode.subgraphId)
            : undefined;
          if (targetSg?.label) {
            boundary = targetSg.label;
          }
        }
      }
    } else {
      const targetSg = toNode?.subgraphId
        ? sgById.get(toNode.subgraphId)
        : undefined;
      if (targetSg?.label) {
        boundary = targetSg.label;
      }
    }

    return {
      from: fromLabel.slice(0, 240),
      to: toLabel.slice(0, 240),
      data: data.slice(0, 240),
      boundary: boundary.slice(0, 240),
    };
  });
}

/**
 * Computes deterministic layered SVG coordinates for any parsed `ParsedMermaidGraph`
 * (`LR` left-to-right for system architecture, `TD` top-to-bottom for execution DAGs).
 */
export function layoutMermaidGraph(
  parsed: ParsedMermaidGraph,
): MermaidLayoutResult {
  const { direction, nodes, subgraphs, edges } = parsed;
  if (nodes.length === 0) {
    return {
      direction,
      width: 560,
      height: 140,
      nodes: [],
      subgraphs: [],
      edges: [],
    };
  }

  // Assign topological layer per node (cycle-safe).
  const incoming = new Map<string, string[]>();
  const nodeIds = new Set(nodes.map((n) => n.id));
  for (const n of nodes) incoming.set(n.id, []);
  for (const e of edges) {
    if (nodeIds.has(e.from) && nodeIds.has(e.to) && e.from !== e.to) {
      incoming.get(e.to)?.push(e.from);
    }
  }

  const sgOrder = new Map(subgraphs.map((sg, idx) => [sg.id, idx]));
  const layerById = new Map<string, number>();
  const visiting = new Set<string>();

  const computeLayer = (id: string): number => {
    const cached = layerById.get(id);
    if (cached !== undefined) return cached;
    if (visiting.has(id)) return 0;
    visiting.add(id);
    const parents = incoming.get(id) ?? [];
    let best = 0;
    for (const p of parents) {
      best = Math.max(best, computeLayer(p) + 1);
    }
    visiting.delete(id);
    layerById.set(id, best);
    return best;
  };

  for (const n of nodes) {
    computeLayer(n.id);
  }

  // If nodes have no edges inside subgraphs (e.g. parallel wave slices), align by subgraph index when TD.
  if (direction === "TD" && subgraphs.length > 1) {
    for (const n of nodes) {
      if (n.subgraphId && sgOrder.has(n.subgraphId)) {
        const sgIdx = sgOrder.get(n.subgraphId)!;
        layerById.set(n.id, Math.max(layerById.get(n.id) ?? 0, sgIdx));
      }
    }
  }

  const byLayer = new Map<number, ParsedMermaidNode[]>();
  for (const n of nodes) {
    const l = layerById.get(n.id) ?? 0;
    const list = byLayer.get(l) ?? [];
    list.push(n);
    byLayer.set(l, list);
  }

  // Sort within each layer by subgraph order for clean cluster grouping.
  for (const list of byLayer.values()) {
    list.sort((a, b) => {
      const sgA = a.subgraphId ? (sgOrder.get(a.subgraphId) ?? 99) : 99;
      const sgB = b.subgraphId ? (sgOrder.get(b.subgraphId) ?? 99) : 99;
      return sgA - sgB;
    });
  }

  const sortedLayers = [...byLayer.keys()].sort((a, b) => a - b);
  const positionedById = new Map<string, PositionedNode>();

  const padX = 36;
  const padY = 42;

  if (direction === "LR") {
    const nodeW = 196;
    const nodeH = 58;
    const colGap = 148;
    const rowGap = 34;
    const maxRows = sortedLayers.reduce(
      (m, l) => Math.max(m, byLayer.get(l)?.length ?? 1),
      1,
    );
    const contentH = maxRows * nodeH + Math.max(0, maxRows - 1) * rowGap;

    sortedLayers.forEach((layerKey, colIdx) => {
      const colNodes = byLayer.get(layerKey) ?? [];
      const colH =
        colNodes.length * nodeH + Math.max(0, colNodes.length - 1) * rowGap;
      const startY = padY + (contentH - colH) / 2;
      const x = padX + colIdx * (nodeW + colGap);

      colNodes.forEach((n, rowIdx) => {
        positionedById.set(n.id, {
          ...n,
          x,
          y: startY + rowIdx * (nodeH + rowGap),
          width: nodeW,
          height: nodeH,
          layer: colIdx,
          row: rowIdx,
        });
      });
    });
  } else {
    const nodeW = 248;
    const nodeH = 62;
    const colGap = 28;
    const rowGap = 76;
    const maxCols = sortedLayers.reduce(
      (m, l) => Math.max(m, byLayer.get(l)?.length ?? 1),
      1,
    );
    const contentW = maxCols * nodeW + Math.max(0, maxCols - 1) * colGap;

    sortedLayers.forEach((layerKey, rowIdx) => {
      const rowNodes = byLayer.get(layerKey) ?? [];
      const rowW =
        rowNodes.length * nodeW + Math.max(0, rowNodes.length - 1) * colGap;
      const startX = padX + (contentW - rowW) / 2;
      const y = padY + rowIdx * (nodeH + rowGap);

      rowNodes.forEach((n, colIdx) => {
        positionedById.set(n.id, {
          ...n,
          x: startX + colIdx * (nodeW + colGap),
          y,
          width: nodeW,
          height: nodeH,
          layer: rowIdx,
          row: colIdx,
        });
      });
    });
  }

  const positionedNodes = [...positionedById.values()];

  const positionedSubgraphs: PositionedSubgraph[] = [];
  for (const sg of subgraphs) {
    const members = sg.nodeIds
      .map((id) => positionedById.get(id))
      .filter((n): n is PositionedNode => Boolean(n));
    if (members.length === 0) continue;
    const minX = Math.min(...members.map((m) => m.x)) - 16;
    const minY = Math.min(...members.map((m) => m.y)) - 28;
    const maxX = Math.max(...members.map((m) => m.x + m.width)) + 16;
    const maxY = Math.max(...members.map((m) => m.y + m.height)) + 14;
    positionedSubgraphs.push({
      id: sg.id,
      label: sg.label,
      x: minX,
      y: minY,
      width: maxX - minX,
      height: maxY - minY,
    });
  }

  const positionedEdges: PositionedEdge[] = [];
  edges.forEach((edge, idx) => {
    const src = positionedById.get(edge.from);
    const dst = positionedById.get(edge.to);
    if (!src || !dst) return;

    let x1: number;
    let y1: number;
    let x2: number;
    let y2: number;
    let pathD: string;

    if (direction === "LR") {
      const forward = dst.x >= src.x;
      x1 = forward ? src.x + src.width : src.x;
      y1 = src.y + src.height / 2;
      x2 = forward ? dst.x : dst.x + dst.width;
      y2 = dst.y + dst.height / 2;
      const dx = Math.max(42, Math.abs(x2 - x1) * 0.45);
      const c1x = forward ? x1 + dx : x1 - dx;
      const c2x = forward ? x2 - dx : x2 + dx;
      pathD = `M ${x1} ${y1} C ${c1x} ${y1}, ${c2x} ${y2}, ${x2} ${y2}`;
    } else {
      const downward = dst.y >= src.y;
      x1 = src.x + src.width / 2;
      y1 = downward ? src.y + src.height : src.y;
      x2 = dst.x + dst.width / 2;
      y2 = downward ? dst.y : dst.y + dst.height;
      const dy = Math.max(32, Math.abs(y2 - y1) * 0.45);
      const c1y = downward ? y1 + dy : y1 - dy;
      const c2y = downward ? y2 - dy : y2 + dy;
      pathD = `M ${x1} ${y1} C ${x1} ${c1y}, ${x2} ${c2y}, ${x2} ${y2}`;
    }

    positionedEdges.push({
      index: idx,
      from: edge.from,
      to: edge.to,
      label: edge.label,
      style: edge.style,
      pathD,
      labelX: (x1 + x2) / 2,
      labelY: (y1 + y2) / 2,
    });
  });

  const maxRight = Math.max(
    520,
    ...positionedNodes.map((n) => n.x + n.width + padX),
    ...positionedSubgraphs.map((sg) => sg.x + sg.width + 24),
  );
  const maxBottom = Math.max(
    150,
    ...positionedNodes.map((n) => n.y + n.height + 28),
    ...positionedSubgraphs.map((sg) => sg.y + sg.height + 24),
  );

  return {
    direction,
    width: Math.ceil(maxRight),
    height: Math.ceil(maxBottom),
    nodes: positionedNodes,
    subgraphs: positionedSubgraphs,
    edges: positionedEdges,
  };
}

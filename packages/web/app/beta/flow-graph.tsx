"use client";

import { useEffect, useId, useMemo, useState } from "react";

import {
  buildExecutionDagMermaid,
  buildSystemArchitectureMermaid,
  computeExecutionWaves,
  extractFlowsFromMermaid,
  isFlowDrifted,
  layoutMermaidGraph,
  parseMermaidFlowchart,
  type DiagramKind,
} from "../../lib/plan-mermaid";
import type { ArchitectureDriftReport } from "../../lib/bridge-client";
import type { GeneratedPlan } from "../../lib/planner";
import type { RoutableCandidate } from "../../lib/routing-types";
import styles from "./beta.module.css";

type DiagramViewMode = "visual" | "split" | "code";

function formatDriftKindLabel(
  kind: ArchitectureDriftReport["items"][number]["kind"],
): string {
  switch (kind) {
    case "undeclared_flow":
      return "Undeclared flow";
    case "missing_planned_flow":
      return "Missing planned flow";
    case "boundary_bypass":
      return "Boundary bypass";
    case "unapproved_ai_sdk":
      return "Unapproved AI SDK";
  }
}

function downloadMermaidFile(filename: string, content: string) {
  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function truncateSvgText(value: string, maxChars: number): string {
  if (value.length <= maxChars) return value;
  return `${value.slice(0, maxChars - 1)}…`;
}

function wrapNodeLines(label: string, maxCharsPerLine: number): [string, string?] {
  const clean = label.trim();
  if (clean.length <= maxCharsPerLine) return [clean];
  const words = clean.split(/\s+/);
  let line1 = "";
  let idx = 0;
  while (idx < words.length) {
    const candidate = line1 ? `${line1} ${words[idx]}` : words[idx]!;
    if (candidate.length > maxCharsPerLine && line1.length > 0) break;
    line1 = candidate;
    idx += 1;
  }
  if (idx >= words.length) {
    return [truncateSvgText(line1, maxCharsPerLine)];
  }
  const rest = words.slice(idx).join(" ");
  return [
    truncateSvgText(line1, maxCharsPerLine),
    truncateSvgText(rest, maxCharsPerLine),
  ];
}

export function FlowGraph({
  flows,
  plan,
  candidates = [],
  customArchitectureMermaid,
  driftReport,
  onRefreshDrift,
  onUpdateFlows,
}: {
  flows: GeneratedPlan["flows"];
  plan?: GeneratedPlan | undefined;
  candidates?: readonly RoutableCandidate[] | undefined;
  customArchitectureMermaid?: string | undefined;
  driftReport?: ArchitectureDriftReport | null | undefined;
  onRefreshDrift?: (() => void) | undefined;
  onUpdateFlows?:
    | ((
        nextFlows: GeneratedPlan["flows"],
        customMermaid?: string | undefined,
      ) => void)
    | undefined;
}) {
  const markerIdBase = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const [diagramKind, setDiagramKind] = useState<DiagramKind>("architecture");
  const [viewMode, setViewMode] = useState<DiagramViewMode>("visual");
  const [zoom, setZoom] = useState<number>(1);
  const [copied, setCopied] = useState(false);
  const [addingFlow, setAddingFlow] = useState(false);
  const [newFlowDraft, setNewFlowDraft] = useState({
    from: "",
    to: "",
    data: "",
    boundary: "",
  });

  const effectivePlan = useMemo(
    () =>
      plan ?? {
        title: "Architecture",
        architecture: [],
        flows,
        tasks: [],
      },
    [plan, flows],
  );

  const canonicalArchMermaid = useMemo(
    () => buildSystemArchitectureMermaid(effectivePlan, driftReport),
    [effectivePlan, driftReport],
  );
  const canonicalDagMermaid = useMemo(
    () =>
      effectivePlan.tasks.length > 0
        ? buildExecutionDagMermaid(effectivePlan, candidates)
        : "",
    [effectivePlan, candidates],
  );

  const baseArchMermaid =
    customArchitectureMermaid?.trim() || canonicalArchMermaid;

  const [archEditorText, setArchEditorText] = useState(baseArchMermaid);
  const [dagEditorText, setDagEditorText] = useState(canonicalDagMermaid);
  const [archDirty, setArchDirty] = useState(false);

  useEffect(() => {
    setArchEditorText(baseArchMermaid);
    setArchDirty(false);
  }, [baseArchMermaid]);

  useEffect(() => {
    setDagEditorText(canonicalDagMermaid);
  }, [canonicalDagMermaid]);

  const hasTasks = effectivePlan.tasks.length > 0;
  const hasDriftItems = Boolean(driftReport && driftReport.items.length > 0);
  const waveSummary = useMemo(
    () => computeExecutionWaves(effectivePlan.tasks),
    [effectivePlan.tasks],
  );

  const activeSource =
    diagramKind === "architecture" ? archEditorText : dagEditorText;

  const parsedGraph = useMemo(
    () => parseMermaidFlowchart(activeSource),
    [activeSource],
  );

  const layout = useMemo(() => layoutMermaidGraph(parsedGraph), [parsedGraph]);

  if (
    !flows.length &&
    !hasDriftItems &&
    effectivePlan.architecture.length === 0 &&
    !hasTasks
  ) {
    return null;
  }

  async function handleCopyMermaid() {
    try {
      await navigator.clipboard.writeText(activeSource);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard unavailable in restricted context.
    }
  }

  function handleSyncMermaidToPlan() {
    if (!onUpdateFlows || diagramKind !== "architecture") return;
    if (parsedGraph.diagnostics.length > 0) return;
    const extractedFlows = extractFlowsFromMermaid(parsedGraph);
    onUpdateFlows(extractedFlows, archEditorText.trim());
    setArchDirty(false);
  }

  function handleResetMermaid() {
    if (diagramKind === "architecture") {
      const fresh = buildSystemArchitectureMermaid(effectivePlan, driftReport);
      setArchEditorText(fresh);
      setArchDirty(false);
      onUpdateFlows?.(flows, undefined);
    } else {
      setDagEditorText(canonicalDagMermaid);
    }
  }

  function handleAddQuickFlow() {
    if (!onUpdateFlows) return;
    const from = newFlowDraft.from.trim();
    const to = newFlowDraft.to.trim();
    const data = newFlowDraft.data.trim();
    const boundary =
      newFlowDraft.boundary.trim() || "Authenticated server boundary";
    if (!from || !to || !data) return;
    const nextFlows = [...flows, { from, to, data, boundary }].slice(0, 14);
    onUpdateFlows(nextFlows, undefined);
    setNewFlowDraft({ from: "", to: "", data: "", boundary: "" });
    setAddingFlow(false);
  }

  function handleRemoveFlow(indexToRemove: number) {
    if (!onUpdateFlows) return;
    const nextFlows = flows.filter((_, idx) => idx !== indexToRemove);
    onUpdateFlows(nextFlows, undefined);
  }

  const arrowNormalId = `arrow-normal-${markerIdBase}`;
  const arrowDriftId = `arrow-drift-${markerIdBase}`;

  return (
    <div
      className={styles.flowGraph}
      role="region"
      aria-label="Data flows and trust boundaries diagram"
    >
      <div className={styles.flowGraphHeader}>
        <div className={styles.flowGraphTitleGroup}>
          <h4>Architecture &amp; execution diagrams</h4>
          <span className={styles.flowGraphCount}>
            {diagramKind === "architecture"
              ? `${flows.length} ${flows.length === 1 ? "flow" : "flows"}`
              : `${effectivePlan.tasks.length} ${effectivePlan.tasks.length === 1 ? "slice" : "slices"} · ${waveSummary.waves.length} ${waveSummary.waves.length === 1 ? "wave" : "waves"}`}
          </span>
          {diagramKind === "dag" && waveSummary.maxParallelism > 1 && (
            <span className={styles.parallelWaveBadge}>
              Up to {waveSummary.maxParallelism}x parallel worktrees
            </span>
          )}
          {Boolean(customArchitectureMermaid?.trim()) &&
            diagramKind === "architecture" && (
              <span className={styles.editedBadge}>Custom Mermaid synced</span>
            )}
        </div>

        <div className={styles.flowGraphRadarActions}>
          {driftReport && (
            <span
              className={`${styles.driftStatusBadge} ${
                driftReport.status === "aligned"
                  ? styles.driftStatusAligned
                  : driftReport.status === "drifted"
                    ? styles.driftStatusDrifted
                    : styles.driftStatusIdle
              }`}
              data-drift-status={driftReport.status}
            >
              {driftReport.status === "aligned"
                ? `Drift radar: Aligned ✓ (${driftReport.observedEdgesCount} scanned edges)`
                : driftReport.status === "drifted"
                  ? `Drift radar: ${driftReport.items.length} ${driftReport.items.length === 1 ? "finding" : "findings"}`
                  : "Drift radar: Apply plan to activate"}
            </span>
          )}
          {onRefreshDrift && (
            <button
              type="button"
              className={styles.miniCopyBtn}
              onClick={onRefreshDrift}
            >
              Rescan drift
            </button>
          )}
        </div>
      </div>

      <div className={styles.diagramStudioToolbar}>
        <div
          className={styles.diagramKindTabs}
          role="tablist"
          aria-label="Diagram type"
        >
          <button
            type="button"
            role="tab"
            aria-selected={diagramKind === "architecture"}
            className={`${styles.diagramPillBtn} ${
              diagramKind === "architecture" ? styles.diagramPillBtnActive : ""
            }`}
            onClick={() => setDiagramKind("architecture")}
          >
            System &amp; trust boundaries
          </button>
          {hasTasks && (
            <button
              type="button"
              role="tab"
              aria-selected={diagramKind === "dag"}
              className={`${styles.diagramPillBtn} ${
                diagramKind === "dag" ? styles.diagramPillBtnActive : ""
              }`}
              onClick={() => setDiagramKind("dag")}
            >
              Execution wave &amp; model DAG ({waveSummary.waves.length}{" "}
              {waveSummary.waves.length === 1 ? "wave" : "waves"})
            </button>
          )}
        </div>

        <div className={styles.diagramModeControls}>
          <div
            className={styles.diagramViewSwitch}
            role="group"
            aria-label="Diagram editor mode"
          >
            <button
              type="button"
              aria-pressed={viewMode === "visual"}
              className={`${styles.diagramModeBtn} ${
                viewMode === "visual" ? styles.diagramModeBtnActive : ""
              }`}
              onClick={() => setViewMode("visual")}
            >
              Visual
            </button>
            <button
              type="button"
              aria-pressed={viewMode === "split"}
              className={`${styles.diagramModeBtn} ${
                viewMode === "split" ? styles.diagramModeBtnActive : ""
              }`}
              onClick={() => setViewMode("split")}
            >
              Split · Edit Mermaid
            </button>
            <button
              type="button"
              aria-pressed={viewMode === "code"}
              className={`${styles.diagramModeBtn} ${
                viewMode === "code" ? styles.diagramModeBtnActive : ""
              }`}
              onClick={() => setViewMode("code")}
            >
              Mermaid code
            </button>
          </div>

          <button
            type="button"
            className={styles.miniCopyBtn}
            onClick={() => void handleCopyMermaid()}
          >
            {copied ? "Copied .mmd ✓" : "Copy Mermaid"}
          </button>
          <button
            type="button"
            className={styles.miniCopyBtn}
            onClick={() =>
              downloadMermaidFile(
                diagramKind === "architecture"
                  ? "architecture.mmd"
                  : "execution-dag.mmd",
                activeSource,
              )
            }
          >
            Download .mmd
          </button>
          {diagramKind === "architecture" && onUpdateFlows && (
            <button
              type="button"
              className={styles.miniCopyBtn}
              aria-expanded={addingFlow}
              onClick={() => setAddingFlow((v) => !v)}
            >
              {addingFlow ? "Cancel" : "+ Add flow"}
            </button>
          )}
        </div>
      </div>

      {addingFlow && diagramKind === "architecture" && onUpdateFlows && (
        <div
          className={styles.quickFlowBuilder}
          aria-label="Add architecture data flow"
        >
          <input
            type="text"
            aria-label="Flow source component"
            placeholder="Source (e.g. Browser Client)"
            value={newFlowDraft.from}
            onChange={(e) =>
              setNewFlowDraft({ ...newFlowDraft, from: e.target.value })
            }
          />
          <input
            type="text"
            aria-label="Flow target component"
            placeholder="Target (e.g. Import Worker)"
            value={newFlowDraft.to}
            onChange={(e) =>
              setNewFlowDraft({ ...newFlowDraft, to: e.target.value })
            }
          />
          <input
            type="text"
            aria-label="Flow data payload"
            placeholder="Data payload (e.g. Validated CSV batch)"
            value={newFlowDraft.data}
            onChange={(e) =>
              setNewFlowDraft({ ...newFlowDraft, data: e.target.value })
            }
          />
          <input
            type="text"
            aria-label="Flow trust boundary"
            placeholder="Boundary (e.g. JWT workspace session)"
            value={newFlowDraft.boundary}
            onChange={(e) =>
              setNewFlowDraft({ ...newFlowDraft, boundary: e.target.value })
            }
          />
          <button
            type="button"
            className={styles.primaryAction}
            disabled={
              !newFlowDraft.from.trim() ||
              !newFlowDraft.to.trim() ||
              !newFlowDraft.data.trim()
            }
            onClick={handleAddQuickFlow}
          >
            Add to diagram
          </button>
        </div>
      )}

      <div
        className={`${styles.diagramWorkspace} ${
          viewMode === "split" ? styles.diagramWorkspaceSplit : ""
        }`}
      >
        {viewMode !== "code" && (
          <div className={styles.diagramCanvasWrap}>
            {layout.nodes.length > 0 && (
              <div className={styles.diagramZoomControls} aria-label="Diagram zoom controls">
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(0.7, Number((z - 0.15).toFixed(2))))}
                  aria-label="Zoom out diagram"
                  title="Zoom out"
                >
                  −
                </button>
                <button
                  type="button"
                  onClick={() => setZoom(1)}
                  aria-label="Reset diagram zoom"
                  title="Reset to 100%"
                >
                  {Math.round(zoom * 100)}%
                </button>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(1.6, Number((z + 0.15).toFixed(2))))}
                  aria-label="Zoom in diagram"
                  title="Zoom in"
                >
                  +
                </button>
              </div>
            )}
            {layout.nodes.length > 0 ? (
              <svg
                className={styles.mermaidSvgCanvas}
                viewBox={`0 0 ${layout.width} ${layout.height}`}
                style={{
                  width: `${Math.round(zoom * 100)}%`,
                  minWidth: zoom > 1 ? `${Math.round(layout.width * zoom)}px` : undefined,
                }}
                role="img"
                aria-label={
                  diagramKind === "architecture"
                    ? "Visual system architecture flowchart"
                    : "Visual parallel execution wave DAG"
                }
              >
                <defs>
                  <filter id={`${markerIdBase}-drift-glow`} x="-20%" y="-20%" width="140%" height="140%">
                    <feGaussianBlur stdDeviation="2.5" result="blur" />
                    <feMerge>
                      <feMergeNode in="blur" />
                      <feMergeNode in="SourceGraphic" />
                    </feMerge>
                  </filter>
                  <marker
                    id={arrowNormalId}
                    viewBox="0 0 10 10"
                    refX="8.5"
                    refY="5"
                    markerWidth="6"
                    markerHeight="6"
                    orient="auto-start-reverse"
                  >
                    <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="#dcc6ac" />
                  </marker>
                  <marker
                    id={arrowDriftId}
                    viewBox="0 0 10 10"
                    refX="8.5"
                    refY="5"
                    markerWidth="6"
                    markerHeight="6"
                    orient="auto-start-reverse"
                  >
                    <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="#e07a72" />
                  </marker>
                </defs>

                {layout.subgraphs.map((sg) => (
                  <g key={sg.id}>
                    <rect
                      x={sg.x}
                      y={sg.y}
                      width={sg.width}
                      height={sg.height}
                      rx={2}
                      fill="rgba(16, 20, 25, 0.72)"
                      stroke="rgba(220, 198, 172, 0.24)"
                      strokeWidth="1"
                      strokeDasharray="4 3"
                    />
                    <text
                      x={sg.x + 10}
                      y={sg.y + 16}
                      fill="#b5aa99"
                      fontSize="10"
                      fontFamily="ui-monospace, SFMono-Regular, monospace"
                      letterSpacing="0.08em"
                    >
                      {truncateSvgText(sg.label.toUpperCase(), 42)}
                    </text>
                  </g>
                ))}

                {layout.edges.map((edge) => {
                  const isDriftedEdge =
                    edge.style === "dashed" || /^DRIFT\b/i.test(edge.label);
                  const shortEdgeLabel = edge.label
                    ? truncateSvgText(edge.label, 38)
                    : "";
                  const pillW = Math.max(64, shortEdgeLabel.length * 6.1 + 14);
                  return (
                    <g key={`edge-${edge.index}`}>
                      <path
                        d={edge.pathD}
                        className={isDriftedEdge ? styles.driftedEdgePath : undefined}
                        fill="none"
                        stroke={
                          isDriftedEdge
                            ? "#f06a62"
                            : "rgba(220, 198, 172, 0.52)"
                        }
                        strokeWidth={
                          isDriftedEdge ? "2.1" : edge.style === "thick" ? "1.8" : "1.3"
                        }
                        strokeDasharray={
                          isDriftedEdge ? "6 4" : edge.style === "dashed" ? "4 3" : undefined
                        }
                        filter={
                          isDriftedEdge ? `url(#${markerIdBase}-drift-glow)` : undefined
                        }
                        markerEnd={`url(#${
                          isDriftedEdge ? arrowDriftId : arrowNormalId
                        })`}
                      />
                      {shortEdgeLabel && (
                        <g
                          transform={`translate(${edge.labelX - pillW / 2}, ${
                            edge.labelY - 10
                          })`}
                        >
                          <rect
                            width={pillW}
                            height={20}
                            rx={2}
                            fill="#0b0e12"
                            stroke={
                              isDriftedEdge
                                ? "#9f4640"
                                : "rgba(220, 198, 172, 0.26)"
                            }
                            strokeWidth="1"
                          />
                          <text
                            x={pillW / 2}
                            y={13.5}
                            textAnchor="middle"
                            fill={isDriftedEdge ? "#f5b5ae" : "#ded6c8"}
                            fontSize="9.8"
                            fontFamily="ui-monospace, SFMono-Regular, monospace"
                          >
                            {shortEdgeLabel}
                          </text>
                        </g>
                      )}
                    </g>
                  );
                })}

                {layout.nodes.map((node) => {
                  const strokeColor =
                    node.className === "drifted"
                      ? "#e07a72"
                      : node.className === "frontier"
                        ? "#d08d2e"
                        : node.className === "fast"
                          ? "#7ec49b"
                          : node.className === "local"
                            ? "#dcc6ac"
                            : "rgba(220, 198, 172, 0.36)";
                  const fillBg =
                    node.className === "drifted"
                      ? "#221214"
                      : node.className === "frontier"
                        ? "#1c1610"
                        : node.className === "fast"
                          ? "#101d16"
                          : "#12161c";
                  const maxChars = layout.direction === "LR" ? 25 : 32;
                  const [line1, line2] = wrapNodeLines(node.label, maxChars);
                  return (
                    <g
                      key={node.id}
                      transform={`translate(${node.x}, ${node.y})`}
                    >
                      <rect
                        width={node.width}
                        height={node.height}
                        rx={2}
                        fill={fillBg}
                        stroke={strokeColor}
                        strokeWidth={node.className ? "1.35" : "1"}
                        strokeDasharray={
                          node.className === "local" ? "4 3" : undefined
                        }
                      />
                      <line
                        x1={0.5}
                        y1={1}
                        x2={0.5}
                        y2={node.height - 1}
                        stroke={strokeColor}
                        strokeWidth="2.5"
                      />
                      <text
                        x={node.width / 2}
                        y={line2 ? node.height / 2 - 4 : node.height / 2 + 4}
                        textAnchor="middle"
                        fill="#f5f2eb"
                        fontSize="11.8"
                        fontWeight="500"
                      >
                        {line1}
                      </text>
                      {line2 && (
                        <text
                          x={node.width / 2}
                          y={node.height / 2 + 13}
                          textAnchor="middle"
                          fill="#b9b0a2"
                          fontSize="10.2"
                          fontFamily="ui-monospace, SFMono-Regular, monospace"
                        >
                          {line2}
                        </text>
                      )}
                    </g>
                  );
                })}
              </svg>
            ) : (
              <p className={styles.diagramEmptyNote}>
                Add nodes or edges in the Mermaid editor to preview the diagram.
              </p>
            )}
            {layout.nodes.length > 0 && (
              <div className={styles.diagramLegendBar} aria-label="Diagram color legend">
                {diagramKind === "dag" ? (
                  <>
                    <span className={styles.legendItem}>
                      <i className={styles.legendSwatchFrontier} aria-hidden="true" />
                      Frontier tier
                    </span>
                    <span className={styles.legendItem}>
                      <i className={styles.legendSwatchFast} aria-hidden="true" />
                      Balanced / Fast
                    </span>
                    <span className={styles.legendItem}>
                      <i className={styles.legendSwatchLocal} aria-hidden="true" />
                      Local OSS ($0)
                    </span>
                  </>
                ) : (
                  <>
                    <span className={styles.legendItem}>
                      <i className={styles.legendSwatchNormal} aria-hidden="true" />
                      Declared boundary
                    </span>
                    <span className={styles.legendItem}>
                      <i className={styles.legendSwatchDrift} aria-hidden="true" />
                      Drift / policy violation
                    </span>
                  </>
                )}
              </div>
            )}
          </div>
        )}

        {viewMode !== "visual" && (
          <div className={styles.mermaidEditorPane}>
            <div className={styles.mermaidEditorBar}>
              <span>
                Editable Mermaid (<code>flowchart {parsedGraph.direction}</code>)
              </span>
              <div className={styles.mermaidEditorActions}>
                {diagramKind === "architecture" && onUpdateFlows && (
                  <button
                    type="button"
                    className={styles.primaryAction}
                    disabled={parsedGraph.diagnostics.length > 0 || !archDirty}
                    onClick={handleSyncMermaidToPlan}
                  >
                    {archDirty
                      ? "Apply Mermaid to plan ↵"
                      : "Synced with plan ✓"}
                  </button>
                )}
                <button
                  type="button"
                  className={styles.textButton}
                  onClick={handleResetMermaid}
                >
                  Reset
                </button>
              </div>
            </div>
            <textarea
              className={styles.mermaidTextarea}
              aria-label="Editable Mermaid diagram source"
              spellCheck={false}
              rows={10}
              value={activeSource}
              onChange={(event) => {
                const next = event.target.value;
                if (diagramKind === "architecture") {
                  setArchEditorText(next);
                  setArchDirty(true);
                } else {
                  setDagEditorText(next);
                }
              }}
            />
            {parsedGraph.diagnostics.length > 0 ? (
              <ul
                className={styles.mermaidDiagnostics}
                role="alert"
                aria-label="Mermaid syntax diagnostics"
              >
                {parsedGraph.diagnostics.map((d, idx) => (
                  <li key={`${d.line}-${idx}`}>
                    Line {d.line}: {d.message}
                  </li>
                ))}
              </ul>
            ) : (
              <p className={styles.mermaidEditorHint}>
                {diagramKind === "architecture"
                  ? 'Tip: Edit nodes or add `serviceA["Auth API"] -->|"JWT claims · Verified session"| db["Postgres"]` and click Apply Mermaid to plan to two-way sync flows & PLAN.md.'
                  : "Live DAG reflects current slice dependencies, parallel waves, and routed coding models."}
              </p>
            )}
          </div>
        )}
      </div>

      {diagramKind === "architecture" && flows.length > 0 && (
        <div className={styles.flowScheduleWrap}>
          <div className={styles.flowScheduleHeader} aria-hidden="true">
            <span>#</span>
            <span>Route (Source → Target)</span>
            <span>Payload</span>
            <span>Trust boundary</span>
            <span />
          </div>
          <ol className={styles.flowDiagramList}>
            {flows.map((flow, index) => {
              const drifted = isFlowDrifted(flow, driftReport);
              return (
                <li
                  className={`${styles.flowEdgeCard} ${
                    drifted ? styles.flowEdgeDrifted : ""
                  }`}
                  key={`${flow.from}-${flow.to}-${index}`}
                  data-drifted={drifted ? "true" : undefined}
                >
                  <span className={styles.flowRowIndex}>
                    {String(index + 1).padStart(2, "0")}
                  </span>

                  <div className={styles.flowRouteCell}>
                    <strong>{flow.from}</strong>
                    <span className={styles.flowRouteArrow} aria-hidden="true">
                      →
                    </span>
                    <strong>{flow.to}</strong>
                  </div>

                  <span className={styles.flowDataLabel}>{flow.data}</span>

                  <span className={styles.flowBoundaryBadge}>
                    <span>{flow.boundary}</span>
                  </span>

                  <div className={styles.flowRowActionCell}>
                    {onUpdateFlows && flows.length > 1 && (
                      <button
                        type="button"
                        className={styles.removeFlowBtn}
                        aria-label={`Remove flow ${flow.from} to ${flow.to}`}
                        title="Remove flow"
                        onClick={() => handleRemoveFlow(index)}
                      >
                        ×
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        </div>
      )}

      {driftReport && driftReport.items.length > 0 && (
        <div
          className={styles.driftRadarList}
          role="region"
          aria-label="Architecture drift findings"
        >
          <div className={styles.driftRadarHeader}>
            <strong>Observed repository drift findings</strong>
            <small>
              Scanned {driftReport.scannedAt.slice(0, 19).replace("T", " ")}
            </small>
          </div>
          <ul>
            {driftReport.items.map((item, idx) => (
              <li
                key={`${item.kind}-${item.from}-${item.to}-${idx}`}
                className={`${styles.driftFindingItem} ${
                  item.severity === "error"
                    ? styles.driftFindingError
                    : item.severity === "warning"
                      ? styles.driftFindingWarning
                      : styles.driftFindingInfo
                }`}
              >
                <div className={styles.driftFindingTop}>
                  <span className={styles.driftKindPill}>
                    {formatDriftKindLabel(item.kind)}
                  </span>
                  <strong>
                    {item.from} → {item.to}
                  </strong>
                  {item.boundary && (
                    <span className={styles.driftBoundaryText}>
                      ({item.boundary})
                    </span>
                  )}
                </div>
                <p>{item.detail}</p>
                {item.evidencePaths.length > 0 && (
                  <div className={styles.driftEvidenceRow}>
                    {item.evidencePaths.map((evPath) => (
                      <code key={evPath}>{evPath}</code>
                    ))}
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

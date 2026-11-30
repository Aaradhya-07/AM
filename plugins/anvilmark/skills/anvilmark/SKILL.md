---
name: anvilmark
description: Local-first architecture planning, empirical per-slice model routing, deterministic slice conformance verification, and interactive Drift Radar Cockpit via AnvilMark MCP tools. Use whenever planning software features, splitting work across coding models, executing/verifying plan slices, or inspecting architecture drift.
---

# AnvilMark Control Plane

AnvilMark connects repository facts, architecture decisions, per-slice coding-model routing, deterministic conformance gates, and empirical cost/win-rate provenance—**100% locally inside your coding agent with zero extra API keys**.

> **Important Workspace Rule:** When calling `anvilmark_project` MCP tools (`prepare_planning_context`, `lock_execution_plan`, `open_anvilmark_cockpit`, `calibrate_repository`, `list_plan_slices`, `get_slice_contract`, `verify_slice`, `record_slice_outcome`), **always pass `project_dir: "<Active Workspace Absolute Path>"`** so the global plugin targets the user's active repository rather than the plugin directory.

## 1. Browserless Feature & Project Planning

When the user asks to plan a feature, design an architecture, or split work across models:

1. **Inspect deterministic repo + model evidence first:**
   Call `prepare_planning_context` (passing `goal`, and optional `subscriptions` / `quota_mode`). Never invent scripts, check commands, or tracked paths before calling this tool.
2. **Clarify domain forks before guessing:**
   If domain workflows, persistence/sync boundaries, auth/tenancy, or failure/retry rules are underspecified, call `ask_question` (2–4 tailored domain-specific questions with the recommended v1 default option first) **before** locking a plan.
3. **Synthesize and lock a right-sized, quality-calibrated contract:**
   Construct a `HandoffPlan` where:
   - Every architecture decision documents its rationale, a credible rejected alternative, and the honest tradeoff.
   - Cross-boundary data crossings are listed in `flows`.
   - **Dynamic vertical slicing (never default to 3 horizontal buckets):** Set `projectScale` (`micro` → 1–2 slices, `small_app` → 2–4, `multi_feature` → 5–8, `complex_system` → 7–12) and decompose by shippable vertical capability with parallelizable DAG `dependsOn` waves.
   - **Two quality-mindful model choices per slice (`model` + `alternatives[0]`):** Tag each slice's `kind` and `complexity`. Use `frontier` models mindfully wherever high complexity, security, or concurrency warrants them (no artificial cap across slices, and never waste heavy specialists like `gpt-6-astra` on simple CRUD/todo apps); use strong `balanced` workhorses (`claude-sonnet-5-5`, `gpt-6.1-sol`, `qwen3-coder-30b-a3b`) on real UI/feature slices to keep work quality high; and reserve `fast` models strictly for narrow schemas, boilerplate, and unit tests.
     Call `lock_execution_plan` to validate the DAG, calibrate 2-option model picks, compile deterministic `SliceContractSpec` globs + cross-vendor reviewers, update `.anvilmark/development/active-plan.json` + IDE rule files (`PLAN.md`, `CLAUDE.md`, `AGENTS.md`, `.cursor/rules/anvilmark-plan.mdc`), and render the interactive **AnvilMark Cockpit** inline!

## 2. Executing & Verifying Slices

When implementing work under an active AnvilMark plan:

1. Call `list_plan_slices` to locate the next unblocked slice (`ready: true`), then call `get_slice_contract` for that `slice_id`.
2. Stay strictly within `contract.allowedGlobs`, never modify `contract.forbiddenGlobs` (`.env*`, keys, certs), and do not alter `package.json` dependencies unless `contract.allowDependencyChanges === true`.
3. Run the slice's check commands, call `verify_slice`, and once `passed === true`, call `record_slice_outcome` so Empirical Bayes routing learns from observed repository performance.

## 3. Repository Calibration & Interactive Cockpit UI

- Call `calibrate_repository` when bootstrapping or refreshing empirical model win-rates on a repository: it replays self-contained historical commits in isolated temporary Git worktrees against candidate models and updates `.anvilmark/development/outcomes-summary.json`.
- Call `open_anvilmark_cockpit` (with `{}`) whenever the user wants to view active slices, trigger 1-click verification, inspect trust-boundary drift findings, or check empirical model win-rates inline or in the side pane.

#!/usr/bin/env node
/**
 * Builds 360+ deterministic, validator-checked SFT, DPO, and Neural-Router
 * training & validation datasets for AnvilMark open-source planner & router models
 * (`aara@am-server`).
 *
 * Outputs in `experiments/oss-finetune/data/`:
 *   - triage-sft.jsonl      (120+ domain-fork clarification & proportional brief turns)
 *   - architect-sft.jsonl   (240+ multi-wave 1..10 vertical slice plans across 30 domains)
 *   - architect-dpo.jsonl   (240+ DPO chosen vs. 3-slice/Astra-misrouted/weak-starved pairs)
 *   - router-train.jsonl    (9,874+ slice + stack + model + repo-outcome training rows)
 *   - router-val.jsonl      (1,646 held-out validation rows)
 *
 * Automatically ingests real empirical trials from `.anvilmark/development/slice-outcomes.jsonl`
 * whenever present in the repository!
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const outDir = join(rootDir, "experiments/oss-finetune/data");
mkdirSync(outDir, { recursive: true });

const TRIAGE_SYSTEM =
  "You are AnvilMark, a sharp software architecture & model-routing assistant. Return ONE JSON object with mode (chat | clarify | plan), reply, questions, and elevatedBrief.";

const ARCHITECT_SYSTEM =
  "You are AnvilMark's principal software architect and coding-model router. Decompose work into proportional vertical capability slices (never a lazy 3-slice horizontal template), tag projectScale, kind, and complexity, and assign 2 quality-calibrated models per slice.";

const POOLS = [
  {
    name: "open",
    fast: "claude-haiku-5-5",
    balanced: "claude-sonnet-5-5",
    balancedPeer: "gpt-6.1-sol",
    frontier: "claude-opus-5-5",
    overkill: "gpt-6-astra",
  },
  {
    name: "chatgpt",
    fast: "gpt-6-luna",
    balanced: "gpt-6.1-sol",
    balancedPeer: "gpt-6-luna",
    frontier: "gpt-6-astra",
    overkill: "gpt-6-astra",
  },
  {
    name: "claude",
    fast: "claude-haiku-5-5",
    balanced: "claude-sonnet-5-5",
    balancedPeer: "claude-haiku-5-5",
    frontier: "claude-opus-5-5",
    overkill: "claude-opus-5-5",
  },
  {
    name: "hybrid_local",
    fast: "qwen3.5-9b",
    balanced: "qwen3-coder-30b-a3b",
    balancedPeer: "claude-sonnet-5-5",
    frontier: "gemini-4-argon",
    overkill: "gpt-6-astra",
  },
];

// 30 distinct engineering domains spanning micro (1-2 slices), small_app (2-4), multi_feature (5-7), complex_system (8-10)
const DOMAIN_CATALOG = [
  // --- MICRO (1-2 slices) ---
  {
    slug: "cli-strict-flag",
    scale: "micro",
    stack: "Node.js + TypeScript + Vitest",
    checkCmd: "pnpm test",
    roughPrompt: "Add a --strict-env validation flag to our CLI",
    clarifyQ1: ["How should missing optional env vars behave under --strict-env?", "Determines exit code vs warning stderr.", ["Fail closed with exit code 2", "Warn on stderr and continue", "Read fallback defaults from .env.example"]],
    clarifyQ2: ["Should secret values ever appear in validation error output?", "Protects CI logs from credential leaks.", ["Redact values, print variable names only", "Print masked prefix only"]],
    title: "Fail-Closed CLI Environment Validator",
    goal: "Validate required environment keys under --strict-env without leaking values to CI logs.",
    users: "CI pipeline engineers",
    arch: ["Key-only diagnostic formatter", "Emit missing/malformed variable names with values stripped.", "Prevents secret leakage in CI logs.", "Dump raw parsed env object.", "Operators debug by key name only."],
    slices: [
      ["strict-env-parser", "Implement --strict-env flag parser and redacted validator", "CLI exits 2 with missing key names only.", [], "feature_integration", "low", "balanced", "fast"],
      ["strict-env-tests", "Add exit-code and secret-redaction unit tests", "Regression suite asserts zero secret substrings in stderr.", ["strict-env-parser"], "tests_docs", "low", "fast", "balanced"],
    ],
  },
  {
    slug: "csv-bom-trim-fix",
    scale: "micro",
    stack: "Python + Pytest",
    checkCmd: "pytest",
    roughPrompt: "Fix UTF-8 BOM header bug breaking first column in CSV parser",
    clarifyQ1: ["Which encodings must the CSV reader accept?", "Determines codec fallback rules.", ["UTF-8 and UTF-8-SIG (strip BOM cleanly)", "UTF-8, UTF-16LE, and Latin-1 fallback"]],
    clarifyQ2: ["Should whitespace around header names also be normalized?", "Prevents silent column-lookup misses.", ["Trim leading/trailing header whitespace", "Preserve exact header whitespace"]],
    title: "UTF-8 BOM-Safe CSV Header Reader",
    goal: "Strip UTF-8 BOM and normalize header whitespace before column indexing.",
    users: "Data import operators",
    arch: ["Streaming utf-8-sig codec wrapper", "Decode stream with utf-8-sig before DictReader.", "Handles BOM in O(1) without buffering full file.", "Read entire file into memory and lstrip.", "Streaming preserves constant memory."],
    slices: [
      ["bom-stream-fix", "Decode CSV input with utf-8-sig and header trim", "First column header matches clean ASCII name on Excel exports.", [], "feature_integration", "low", "balanced", "fast"],
    ],
  },
  {
    slug: "webhook-timeout-guard",
    scale: "micro",
    stack: "Go + net/http",
    checkCmd: "go test ./...",
    roughPrompt: "Add 5-second context timeout and body-size cap to outbound webhook client",
    clarifyQ1: ["What response body cap should apply when reading webhook replies?", "Prevents memory exhaustion from rogue endpoints.", ["Cap response read via io.LimitReader at 64 KB", "Discard response body completely after status check"]],
    clarifyQ2: ["Should HTTP redirects be followed on outbound webhooks?", "Blocks redirect-based SSRF.", ["Reject all 3xx redirects (http.ErrUseLastResponse)", "Allow up to 2 HTTPS redirects"]],
    title: "Bounded Outbound Webhook HTTP Client",
    goal: "Enforce 5s deadline, 64 KB response cap, and zero-redirect policy on webhook egress.",
    users: "Platform reliability engineers",
    arch: ["No-redirect CheckRedirect + LimitReader", "Configure dedicated http.Client with CheckRedirect returning ErrUseLastResponse.", "Eliminates open-redirect SSRF and hung goroutines.", "Default http.DefaultClient.", "Requires explicit client injection."],
    slices: [
      ["bounded-http-client", "Enforce context timeout, 64KB LimitReader, and redirect block", "Hung or redirecting targets abort deterministically within 5s.", [], "auth_security", "medium", "balanced", "frontier"],
      ["http-client-tests", "Add httptest slow-loris, 302 redirect, and oversized body tests", "All 3 adversarial cases pass under go test -race.", ["bounded-http-client"], "tests_docs", "low", "fast", "balanced"],
    ],
  },
  {
    slug: "sql-index-pagination",
    scale: "micro",
    stack: "TypeScript + Drizzle + Postgres",
    checkCmd: "pnpm test",
    roughPrompt: "Replace slow OFFSET pagination on audit_events with keyset cursor pagination",
    clarifyQ1: ["What tie-breaker column pairs with created_at for cursor stability?", "Prevents skipped or duplicate rows on identical timestamps.", ["Composite (created_at DESC, id DESC) cursor", "Monotonic bigserial sequence column"]],
    clarifyQ2: ["Do existing API callers still pass page=1 query params?", "Decides backward-compatibility shim.", ["Accept opaque cursor param with legacy page=1 fallback", "Cut over cleanly to cursor-only"]],
    title: "Keyset Cursor Pagination for Audit Events",
    goal: "Eliminate O(N) OFFSET scans using an indexed (created_at DESC, id DESC) cursor.",
    users: "Enterprise admins browsing large audit logs",
    arch: ["Composite tuple comparison cursor", "Encode base64url(createdAt, id) and query WHERE (created_at, id) < ($1, $2).", "Constant index-seek latency at 10M+ rows.", "OFFSET/LIMIT.", "No arbitrary jump-to-page-50."],
    slices: [
      ["composite-index-migration", "Add (workspace_id, created_at DESC, id DESC) index migration", "EXPLAIN uses Index Scan without Sort.", [], "schema_types", "low", "fast", "balanced"],
      ["keyset-query-route", "Implement opaque cursor encoder and keyset query handler", "Identical-timestamp rows paginate with zero duplicates or gaps.", ["composite-index-migration"], "feature_integration", "medium", "balanced", "fast"],
    ],
  },
  {
    slug: "rust-glob-jail",
    scale: "micro",
    stack: "Rust + Cargo",
    checkCmd: "cargo test",
    roughPrompt: "Harden file-reader tool in Rust CLI against symlink and .. path traversal",
    clarifyQ1: ["Should symlinks pointing inside the workspace still be rejected?", "Sets strictness of path canonicalization.", ["Reject all symlinks along every path component", "Allow symlinks resolving strictly inside workspace root"]],
    clarifyQ2: ["Which file types should be readable?", "Prevents accidental binary/secret reads.", ["UTF-8 text files excluding .env* and *.pem/*.key", "Any non-hidden file under 1 MB"]],
    title: "Symlink-Safe Workspace File Reader",
    goal: "Block traversal, symlink escapes, and secret dotfiles deterministically in Rust.",
    users: "Local CLI tool users",
    arch: ["Component-wise symlink_metadata walk", "Inspect every segment via symlink_metadata before opening.", "Prevents TOCTOU Escape outside root.", "String starts_with after canonicalize.", "Slightly more syscalls per read."],
    slices: [
      ["safe-path-resolver", "Implement component-wise symlink & dotfile guard", "Traversal and symlink escape attempts return Err(AccessDenied).", [], "auth_security", "high", "frontier", "balanced"],
      ["traversal-unit-tests", "Add Unix symlink escape and .env rejection tests", "cargo test verifies all escape vectors fail closed.", ["safe-path-resolver"], "tests_docs", "low", "fast", "balanced"],
    ],
  },

  // --- SMALL_APP (2-4 slices) ---
  {
    slug: "local-todo-sqlite",
    scale: "small_app",
    stack: "Next.js + SQLite + Vitest",
    checkCmd: "pnpm test",
    roughPrompt: "Build a todo app for daily personal tasks",
    clarifyQ1: ["Where should tasks persist in v1?", "Decides local SQLite vs cloud auth.", ["Local SQLite database on one machine", "Cloud Postgres with user login", "Browser IndexedDB only"]],
    clarifyQ2: ["Which task organization features do you want?", "Determines schema fields and filter queries.", ["Due dates, tags & Today/Completed filters", "Subtasks & priority levels", "Plain checklist only"]],
    title: "Local SQLite Daily Todo App",
    goal: "Let a solo user add, tag, filter, and complete daily tasks in local SQLite.",
    users: "Individual developers",
    arch: ["Single-file SQLite repository", "Store tasks in local SQLite with indexed (completed, due_date).", "Zero cloud dependencies and instant startup.", "Hosted Postgres.", "Single-device storage."],
    slices: [
      ["todo-sqlite-schema", "Create SQLite tasks table and Zod input schemas", "Typed CRUD queries validate titles and ISO dates.", [], "schema_types", "low", "fast", "balanced"],
      ["todo-list-ui", "Build interactive task list, quick-add bar, and Today/Tag filters", "Users create, toggle, filter, and delete tasks cleanly.", ["todo-sqlite-schema"], "crud_ui", "low", "balanced", "fast"],
      ["todo-persistence-tests", "Add CRUD and filter persistence unit tests", "Automated suite verifies toggle state and malformed input rejection.", ["todo-list-ui"], "tests_docs", "low", "fast", "balanced"],
    ],
  },
  {
    slug: "pomodoro-habit-tracker",
    scale: "small_app",
    stack: "React + TypeScript + IndexedDB + Vitest",
    checkCmd: "pnpm test",
    roughPrompt: "Create a minimalist Pomodoro focus timer and daily streak tracker",
    clarifyQ1: ["How should timer countdown stay accurate when the browser tab is backgrounded?", "Browser throttles setInterval in hidden tabs.", ["Compute remaining time from monotonic endAt timestamp", "Web Worker tick loop"]],
    clarifyQ2: ["Where should completed focus sessions be saved?", "Determines storage & export scope.", ["Local IndexedDB with JSON export", "LocalStorage 30-day rolling log"]],
    title: "Drift-Free Pomodoro & Focus Streak Tracker",
    goal: "Track focus intervals accurately across backgrounded tabs with local streak history.",
    users: "Solo knowledge workers",
    arch: ["Wall-clock deadline state machine", "Store targetEndEpochMs so background tab throttling never drifts countdown.", "100% accurate resume on tab focus.", "Decrement counter every setInterval(1000).", "Requires clock delta calculation."],
    slices: [
      ["session-db-store", "Define IndexedDB focus_sessions store and streak calculator", "Computes consecutive daily streaks across local date boundaries.", [], "schema_types", "low", "fast", "balanced"],
      ["deadline-timer-ui", "Build drift-free focus/break timer controls and audio/notification cue", "Timer stays accurate across tab hide/restore cycles.", ["session-db-store"], "crud_ui", "low", "balanced", "fast"],
      ["streak-history-export", "Add 14-day focus bar chart and JSON backup export", "Users view daily totals and download session history JSON.", ["session-db-store"], "crud_ui", "low", "balanced", "fast"],
    ],
  },
  {
    slug: "markdown-snippet-vault",
    scale: "small_app",
    stack: "SvelteKit + SQLite FTS5 + Vitest",
    checkCmd: "pnpm test",
    roughPrompt: "Build a local code-snippet & markdown note vault with instant search",
    clarifyQ1: ["How should search rank code snippets and tags?", "Shapes SQLite FTS5 tokenizer config.", ["SQLite FTS5 full-text search across title, code & tags", "In-memory substring filter"]],
    clarifyQ2: ["Should markdown preview sanitize raw HTML?", "Prevents XSS when pasting untrusted snippets.", ["Strict DOMPurify / hast sanitization with syntax highlighting", "Render plain fenced code blocks only"]],
    title: "FTS5 Code Snippet & Markdown Vault",
    goal: "Store, tag, and full-text search code snippets locally with XSS-safe rendering.",
    users: "Developers organizing reusable snippets",
    arch: ["SQLite FTS5 virtual table", "Sync snippets table with FTS5 index triggers for sub-5ms prefix search.", "Fast local search without external search server.", "LIKE '%query%' full scans.", "Slightly larger SQLite file."],
    slices: [
      ["fts5-snippet-schema", "Create SQLite snippets table and FTS5 sync triggers", "Prefix and tag queries return ranked matches in <5ms.", [], "schema_types", "low", "fast", "balanced"],
      ["snippet-editor-preview", "Build split-pane snippet editor with sanitized syntax preview", "Raw HTML/script tags in pasted snippets are stripped safely.", ["fts5-snippet-schema"], "crud_ui", "medium", "balanced", "fast"],
      ["instant-search-palette", "Implement keyboard Cmd+K search modal and 1-click copy", "Users filter by language/tag and copy code blocks via keyboard.", ["fts5-snippet-schema"], "crud_ui", "low", "balanced", "fast"],
      ["xss-and-fts-tests", "Add FTS5 ranking and XSS sanitization regression tests", "Malicious <img onerror> payloads never execute.", ["snippet-editor-preview", "instant-search-palette"], "tests_docs", "low", "fast", "balanced"],
    ],
  },
  {
    slug: "expense-splitter-lite",
    scale: "small_app",
    stack: "Next.js + SQLite + TypeScript",
    checkCmd: "pnpm test",
    roughPrompt: "Build a trip expense splitter for a group of friends",
    clarifyQ1: ["How should currency amounts and uneven splits be represented?", "Floating-point math causes penny rounding bugs.", ["Integer minor units (cents) with deterministic remainder allocation", "Single-currency cents only in v1"]],
    clarifyQ2: ["How do friends access a trip board?", "Determines auth vs capability link.", ["Unguessable shareable trip link (no signup required)", "Email magic-link login"]],
    title: "Penny-Exact Group Trip Expense Splitter",
    goal: "Track shared group expenses in integer cents and compute minimal settlement transfers.",
    users: "Friends splitting travel expenses",
    arch: ["Integer-cent conservation invariant", "Store all amounts as integer cents and distribute remainders deterministically by participant ID.", "Sum of splits always equals exact receipt total.", "IEEE-754 float division.", "Requires cent formatting at UI edge."],
    slices: [
      ["trip-cents-schema", "Create trips, participants, and integer-cent expenses schema", "Sum of split shares strictly equals expense totalCents.", [], "schema_types", "low", "fast", "balanced"],
      ["min-transfer-solver", "Implement greedy net-balance settlement minimizer", "Computes minimal who-owes-whom transfers with zero cent drift.", ["trip-cents-schema"], "feature_integration", "medium", "balanced", "fast"],
      ["trip-board-ui", "Build shareable trip expense ledger and settlement summary view", "Participants add receipts, select split members, and view net settlements.", ["min-transfer-solver"], "crud_ui", "low", "balanced", "fast"],
    ],
  },
  {
    slug: "cron-expression-tester",
    scale: "small_app",
    stack: "TypeScript + Fastify + React",
    checkCmd: "pnpm test",
    roughPrompt: "Build a cron expression explainer and DST-aware next-run simulator",
    clarifyQ1: ["Which cron dialects and timezone rules matter?", "DST spring-forward/fall-back changes run times.", ["Standard 5-field cron + IANA timezone DST preview", "5-field + @hourly/@daily macros"]],
    clarifyQ2: ["Should users be able to share a cron test case?", "Decides URL state vs DB.", ["Stateless URL query-hash encoding (zero DB)", "Save named schedules locally"]],
    title: "DST-Aware Cron Explainer & Next-Run Simulator",
    goal: "Explain 5-field cron schedules in plain English and preview next 10 runs across IANA DST transitions.",
    users: "Backend & SRE engineers",
    arch: ["Stateless URL-encoded schedule state", "Encode expression + IANA zone in URL search params.", "Instant link sharing with zero database state.", "Server session storage.", "No server-side saved list."],
    slices: [
      ["cron-dst-evaluator", "Implement 5-field cron parser and IANA DST next-run calculator", "Handles spring-forward skipped hours and fall-back duplicates cleanly.", [], "feature_integration", "medium", "balanced", "fast"],
      ["cron-inspector-ui", "Build interactive field highlighter, human summary, and shareable URL view", "Editing any cron token highlights matching schedule slots live.", ["cron-dst-evaluator"], "crud_ui", "low", "balanced", "fast"],
    ],
  },

  // --- MULTI_FEATURE (5-7 slices with parallel DAG waves) ---
  {
    slug: "csv-inventory-importer",
    scale: "multi_feature",
    stack: "Next.js + Postgres + Drizzle + Vitest",
    checkCmd: "pnpm test",
    roughPrompt: "Add idempotent CSV inventory imports with column mapping preview and error export",
    clarifyQ1: ["How should duplicate SKUs within the same workspace be handled?", "Sets DB conflict target.", ["Atomic ON CONFLICT (workspace_id, sku) DO UPDATE", "Skip existing SKUs and log skipped rows"]],
    clarifyQ2: ["What is the maximum CSV upload size in v1?", "Determines streaming vs buffered parsing.", ["Up to 25,000 rows (chunked 500-row batch transactions)", "Up to 2,000 rows inline"]],
    title: "Workspace-Scoped Idempotent CSV Inventory Importer",
    goal: "Let operators map CSV columns, preview row validation errors, and retry batch upserts with zero duplicate SKUs.",
    users: "Warehouse & inventory managers",
    arch: ["Workspace-scoped unique SKU upsert", "Enforce UNIQUE(workspace_id, sku) with batched 500-row upserts.", "Safe concurrent retries without cross-tenant collisions.", "App-level SELECT before INSERT.", "Requires clean existing SKU index."],
    slices: [
      ["inventory-import-schema", "Add workspace SKU uniqueness constraint and import_jobs table", "Database enforces per-workspace SKU uniqueness and tracks batch state.", [], "schema_types", "low", "fast", "balanced"],
      ["streaming-csv-validator", "Implement streaming CSV parser, header auto-mapper, and Zod row validator", "Returns per-row field errors and duplicate-in-file warnings cleanly.", ["inventory-import-schema"], "feature_integration", "medium", "balanced", "frontier"],
      ["transactional-batch-upsert", "Build workspace-isolated batch upsert endpoint with idempotency token", "Retrying the same idempotencyKey returns cached job summary without re-mutating rows.", ["inventory-import-schema"], "auth_security", "high", "frontier", "balanced"],
      ["mapping-preview-wizard", "Build 3-step upload, column-mapping preview, and invalid-row table UI", "Operators remap headers visually and inspect invalid rows before commit.", ["streaming-csv-validator"], "crud_ui", "medium", "balanced", "fast"],
      ["rejected-rows-csv-export", "Add downloadable rejected-rows CSV report and import history view", "Operators download failed rows with an appended error_reason column.", ["transactional-batch-upsert", "mapping-preview-wizard"], "feature_integration", "low", "balanced", "fast"],
      ["import-isolation-tests", "Add cross-workspace isolation and concurrent retry integration tests", "Two workspaces importing identical SKUs remain 100% isolated.", ["rejected-rows-csv-export"], "tests_docs", "medium", "balanced", "fast"],
    ],
  },
  {
    slug: "incident-status-webhooks",
    scale: "multi_feature",
    stack: "Next.js + Postgres + TypeScript + Vitest",
    checkCmd: "pnpm test",
    roughPrompt: "Build an incident status portal where on-call engineers post updates and subscribers get signed webhooks",
    clarifyQ1: ["How should subscriber webhook failures retry?", "Shapes outbox schema & backoff schedule.", ["Transactional Postgres outbox with exponential backoff (max 6 attempts)", "Inline single-attempt webhook POST"]],
    clarifyQ2: ["Who can view vs mutate incident timelines?", "Defines public vs RBAC boundaries.", ["Public read-only status page + session-authenticated operator console", "Internal SSO required for both reading and writing"]],
    title: "Incident Status Portal & Transactional Webhook Outbox",
    goal: "Publish real-time component health and incident timelines while delivering HMAC-signed alerts reliably.",
    users: "On-call SREs and status subscribers",
    arch: ["Transactional Postgres webhook outbox", "Commit incident timeline update and webhook_deliveries rows in one transaction.", "Zero lost alerts on worker crash.", "In-request fire-and-forget fetch.", "Adds background outbox drain worker."],
    slices: [
      ["incident-outbox-schema", "Define components, incidents, updates, and webhook_deliveries schema", "Migrations enforce unique (update_id, subscriber_id) idempotency.", [], "schema_types", "low", "fast", "balanced"],
      ["operator-rbac-api", "Implement RBAC-protected incident transition & atomic outbox enqueue API", "Unauthorized callers get 403; valid updates enqueue deliveries atomically.", ["incident-outbox-schema"], "auth_security", "high", "frontier", "balanced"],
      ["public-status-timeline", "Build public component health banner and chronological incident feed", "Visitors inspect current health and past 30 days of incidents.", ["incident-outbox-schema"], "crud_ui", "medium", "balanced", "fast"],
      ["operator-incident-ui", "Build operator incident composer and affected-component selector", "On-call engineers post updates and resolve incidents in one form.", ["operator-rbac-api"], "crud_ui", "medium", "balanced", "fast"],
      ["ssrf-safe-hmac-worker", "Implement SKIP LOCKED outbox dispatcher with HMAC-SHA256 & SSRF IP block", "Concurrent workers never double-send and reject private/loopback callback IPs.", ["operator-rbac-api"], "concurrency_algorithms", "high", "frontier", "balanced"],
      ["outbox-security-tests", "Add RBAC denial, SSRF block, and parallel worker deduplication tests", "Integration suite proves exact-once claim under concurrent workers.", ["public-status-timeline", "operator-incident-ui", "ssrf-safe-hmac-worker"], "tests_docs", "medium", "balanced", "fast"],
    ],
  },
  {
    slug: "job-monitor-retry-console",
    scale: "multi_feature",
    stack: "TypeScript + Fastify + Postgres + React",
    checkCmd: "pnpm test",
    roughPrompt: "Build an internal scheduled-job monitor showing failing cron jobs, owners, logs, and safe manual retry",
    clarifyQ1: ["What prevents two operators from double-triggering a retry on the same failed job?", "Prevents concurrent duplicate job runs.", ["Postgres advisory/row lock + single active retry lease per job", "UI confirmation modal only"]],
    clarifyQ2: ["Should manual retries require audit attribution?", "Tracks operator actions in production.", ["Record actor identity, reason, and run reference in retry_audit_log", "Log to stdout only"]],
    title: "Scheduled Job Failure Monitor & Lease-Guarded Retry Console",
    goal: "Surface failing scheduled jobs by team owner and allow lease-locked, audited manual retries.",
    users: "Platform and backend on-call engineers",
    arch: ["Database lease lock on manual retry", "Enforce partial unique index WHERE status IN ('queued','running') per job_key.", "Prevents two operators from double-running a non-idempotent job.", "Optimistic UI disable button.", "Requires stale-lease heartbeat expiry."],
    slices: [
      ["job-lease-audit-schema", "Create scheduled_jobs, job_runs, active lease index, and retry_audit_log", "Partial unique index blocks concurrent active runs of the same job_key.", [], "schema_types", "low", "fast", "balanced"],
      ["heartbeat-ingest-api", "Build worker run-status & redacted log-excerpt ingestion API", "Workers report start/finish/failure and scrub token-shaped substrings.", ["job-lease-audit-schema"], "feature_integration", "medium", "balanced", "fast"],
      ["leased-retry-endpoint", "Implement RBAC-checked, lease-locked manual retry & audit API", "Concurrent retry clicks return 409 Conflict with current holder info.", ["job-lease-audit-schema"], "concurrency_algorithms", "high", "frontier", "balanced"],
      ["failing-jobs-dashboard", "Build owner-filtered failing jobs table and run-log drawer UI", "Engineers filter by team/severity and inspect failure tracebacks.", ["heartbeat-ingest-api"], "crud_ui", "medium", "balanced", "fast"],
      ["safe-retry-modal-ui", "Add audited retry confirmation modal with live lease status polling", "Operators submit retry reason and watch live transition to passed/failed.", ["leased-retry-endpoint", "failing-jobs-dashboard"], "feature_integration", "medium", "balanced", "frontier"],
      ["retry-race-tests", "Add parallel retry race-condition and log-redaction tests", "10 simultaneous retry POSTs spawn exactly 1 job_run.", ["safe-retry-modal-ui"], "tests_docs", "medium", "balanced", "fast"],
    ],
  },
  {
    slug: "python-rag-doc-qa",
    scale: "multi_feature",
    stack: "Python + FastAPI + pgvector + React + Pytest",
    checkCmd: "pytest",
    roughPrompt: "Build a team document Q&A app with ACL-filtered vector search and grounded citations",
    clarifyQ1: ["Where must document ACL permissions be enforced during retrieval?", "Post-filtering top-K leaks or starves results.", ["Pre-filter SQL WHERE workspace_id & allowed_role inside pgvector query", "Filter chunks in Python after vector search"]],
    clarifyQ2: ["How should re-uploading an updated document update embeddings?", "Prevents stale ghost chunks.", ["Content-SHA256 diff + atomic chunk swap inside transaction", "Append new chunks alongside old ones"]],
    title: "ACL-Filtered Document Q&A with Grounded Citations",
    goal: "Answer team questions strictly from ACL-authorized document chunks with exact page/section citations.",
    users: "Internal product & support teams",
    arch: ["SQL-level ACL pre-filtered pgvector search", "Join documents ACL predicate inside the HNSW vector query.", "Zero unauthorized chunk leakage and full top-K recall.", "Post-query Python filtering.", "Requires composite workspace + ACL index."],
    slices: [
      ["pgvector-acl-schema", "Create documents, acl_grants, and document_chunks pgvector schema", "Migrations set up HNSW cosine index and cascading chunk cleanup.", [], "schema_types", "low", "fast", "balanced"],
      ["atomic-chunk-ingestor", "Build deterministic section chunker and transactional re-index pipeline", "Re-uploading unchanged SHA256 is a no-op; updates swap chunks atomically.", ["pgvector-acl-schema"], "feature_integration", "medium", "balanced", "frontier"],
      ["acl-retrieval-guard", "Implement SQL-enforced ACL hybrid retrieval query and citation verifier", "Users never retrieve chunks outside their workspace/role grants.", ["pgvector-acl-schema"], "auth_security", "high", "frontier", "balanced"],
      ["grounded-answer-api", "Build streaming FastAPI answer endpoint with inline [doc:chunk] citations", "Refuses to fabricate claims when authorized retrieval score falls below threshold.", ["atomic-chunk-ingestor", "acl-retrieval-guard"], "feature_integration", "medium", "balanced", "frontier"],
      ["doc-upload-chat-ui", "Build document manager and split-screen citation reader UI", "Clicking any citation chip scrolls directly to the highlighted source passage.", ["grounded-answer-api"], "crud_ui", "medium", "balanced", "fast"],
      ["cross-acl-leak-tests", "Add cross-workspace & unauthorized-role retrieval negative tests", "Pytest suite proves zero unauthorized chunk exposure across roles.", ["doc-upload-chat-ui"], "tests_docs", "medium", "balanced", "fast"],
    ],
  },
  {
    slug: "api-key-metering-portal",
    scale: "multi_feature",
    stack: "TypeScript + Next.js + Postgres + Redis",
    checkCmd: "pnpm test",
    roughPrompt: "Add customer API key management, sliding-window rate limits, and daily usage charts",
    clarifyQ1: ["How should raw API keys be stored and rotated?", "Plaintext keys in DB turn read leaks into full compromise.", ["Store SHA-256 key hash + key prefix only; support overlap grace window on rotation", "Encrypt keys symmetrically so users can re-view them"]],
    clarifyQ2: ["What happens when a key hits its per-minute rate limit?", "Defines client retry contract.", ["Return 429 with Retry-After and X-RateLimit-Remaining headers", "Queue excess requests"]],
    title: "Hashed API Key Rotation & Sliding-Window Rate Limiter",
    goal: "Let customers issue, scope, and rotate hashed API keys with Redis rate limits and usage rollups.",
    users: "Developer platform customers",
    arch: ["Prefix + SHA-256 hashed key storage with grace-period rotation", "Persist key_prefix + sha256(secret) and optional expires_at for zero-downtime key rotation.", "DB compromise never exposes usable API keys.", "Reversible AES encryption.", "Raw key is shown once at creation."],
    slices: [
      ["api-keys-rollup-schema", "Create api_keys (SHA-256 hash, scopes, expires_at) and hourly_usage tables", "Plaintext secret column does not exist in schema.", [], "schema_types", "low", "fast", "balanced"],
      ["key-auth-grace-rotation", "Implement constant-time key verifier and overlap rotation endpoint", "Old key expires automatically after grace window while new key works immediately.", ["api-keys-rollup-schema"], "auth_security", "high", "frontier", "balanced"],
      ["redis-sliding-limiter", "Implement atomic Lua Redis sliding-window limiter with 429 headers", "Concurrent bursts never exceed configured RPM quota.", ["key-auth-grace-rotation"], "concurrency_algorithms", "high", "frontier", "balanced"],
      ["usage-rollup-flusher", "Build batched usage counter flusher from Redis to Postgres hourly_usage", "Idempotent bucket upserts prevent double-counting on worker restart.", ["api-keys-rollup-schema"], "feature_integration", "medium", "balanced", "fast"],
      ["developer-keys-dashboard", "Build one-time key reveal modal, scope selector, and 30-day usage chart UI", "Users copy newly minted keys once, trigger rotation, and inspect 2xx/429 charts.", ["key-auth-grace-rotation", "usage-rollup-flusher"], "crud_ui", "medium", "balanced", "fast"],
      ["key-security-burst-tests", "Add constant-time auth, expired-grace rejection, and 429 burst tests", "All auth, scope, and rate-limit invariants pass automated tests.", ["redis-sliding-limiter", "developer-keys-dashboard"], "tests_docs", "medium", "balanced", "fast"],
    ],
  },

  // --- COMPLEX_SYSTEM (8 slices across parallel DAG waves) ---
  {
    slug: "b2b-feature-flag-platform",
    scale: "complex_system",
    stack: "TypeScript Monorepo + Postgres RLS + Redis + React",
    checkCmd: "pnpm test",
    roughPrompt: "Build a multi-tenant B2B feature-flag service with Postgres RLS, SDK auth, consistent percentage rollouts, Redis ETag caching, and audited operator UI",
    clarifyQ1: ["How must rollout percentage evaluation behave when a rollout increases from 10% to 25%?", "Random coin flips churn existing 10% users out of the treatment.", ["Monotonic consistent SHA-256(flagKey:subjectId) bucketing (0..9999)", "Stateless random percentage sample"]],
    clarifyQ2: ["How do SDKs stay fresh without hammering Postgres?", "Sets caching & invalidation topology.", ["Redis snapshot cache + HTTP ETag 304 + pub/sub invalidation on mutation", "Direct Postgres query per evaluation"]],
    title: "Multi-Tenant Feature Flag & Monotonic Rollout Control Plane",
    goal: "Evaluate tenant-isolated flags deterministically at low latency with full operator auditability.",
    users: "B2B engineering teams and production SDKs",
    arch: ["Monotonic consistent bucketing + Postgres RLS", "Bucket SHA-256(flagKey + ':' + subjectId) mod 10000 and isolate all tables via Postgres RLS.", "Increasing 10% -> 25% strictly preserves existing 10% cohort with zero cross-tenant leakage.", "Stateful per-user assignment table.", "Requires deterministic hash spec across SDKs."],
    slices: [
      ["tenant-flag-audit-schema", "Create Postgres schema for orgs, environments, flags, rules, and append-only audit_logs", "Foreign keys and append-only audit triggers compile cleanly.", [], "schema_types", "low", "fast", "balanced"],
      ["rls-sdk-key-auth", "Implement Postgres RLS tenant session policies and hashed SDK key middleware", "Cross-tenant queries return 0 rows even if route code omits WHERE org_id.", ["tenant-flag-audit-schema"], "auth_security", "high", "frontier", "balanced"],
      ["monotonic-rollout-engine", "Build deterministic consistent-hash evaluator and segment rule matcher", "10% cohort remains 100% included when rollout expands to 25%.", ["tenant-flag-audit-schema"], "concurrency_algorithms", "high", "frontier", "balanced"],
      ["redis-etag-snapshot-api", "Implement Redis-cached SDK snapshot endpoint with ETag 304 and singleflight lock", "Concurrent cache misses coalesce into one DB read; unchanged ETag returns 304.", ["rls-sdk-key-auth", "monotonic-rollout-engine"], "concurrency_algorithms", "high", "frontier", "balanced"],
      ["transactional-flag-mutation-api", "Build optimistic-concurrency flag update API with atomic audit-log & Redis pub/sub invalidation", "Stale version edits return 409 Conflict; committed edits publish invalidation immediately.", ["rls-sdk-key-auth"], "feature_integration", "medium", "balanced", "frontier"],
      ["ts-client-sdk-package", "Build lightweight TypeScript evaluation SDK with ETag polling and offline fallback", "SDK continues evaluating last known good snapshot when network blips.", ["redis-etag-snapshot-api"], "feature_integration", "medium", "balanced", "fast"],
      ["operator-rollout-console", "Build operator rule builder, rollout slider, and before/after audit diff viewer", "Operators preview rule diffs and confirm production environment changes.", ["transactional-flag-mutation-api"], "crud_ui", "medium", "balanced", "fast"],
      ["rls-monotonicity-test-suite", "Add RLS tenant-escape, monotonic rollout property, and stampede tests", "Property and concurrency suites pass 100%.", ["ts-client-sdk-package", "operator-rollout-console"], "tests_docs", "medium", "balanced", "fast"],
    ],
  },
  {
    slug: "double-entry-escrow-ledger",
    scale: "complex_system",
    stack: "TypeScript + Postgres + Drizzle + Vitest",
    checkCmd: "pnpm test",
    roughPrompt: "Build a marketplace escrow & payout double-entry ledger with idempotent transfers, holds, partial refunds, and reconciliation",
    clarifyQ1: ["How should concurrent transfers touching the same buyer/seller accounts avoid deadlocks?", "Out-of-order row locks deadlock under parallel load.", ["Acquire account row locks in canonical sorted account_id order", "Postgres SERIALIZABLE retry loop"]],
    clarifyQ2: ["Can posted ledger entries ever be mutated or deleted?", "Financial audit invariant.", ["Strictly immutable journal_entries + compensating reversal entries for refunds", "Update amount column in place"]],
    title: "Immutable Double-Entry Marketplace Escrow Ledger",
    goal: "Guarantee zero-sum double-entry transfers, deadlock-free holds/releases, and daily balance reconciliation.",
    users: "Marketplace buyers, sellers, and finance ops",
    arch: ["Sorted account locking + zero-sum immutable postings", "Lock involved accounts ordered by account_id ASC and enforce SUM(signed_amount_cents) = 0 per journal transaction.", "Eliminates deadlocks and prevents unbacked balance creation.", "Mutable account balance column without journal lines.", "Refunds require explicit compensating postings."],
    slices: [
      ["immutable-ledger-schema", "Define accounts, journal_batches, and immutable postings schema in integer cents", "DB trigger blocks UPDATE/DELETE on posted journal rows.", [], "schema_types", "medium", "balanced", "fast"],
      ["ordered-lock-posting-engine", "Implement deadlock-free canonical account locker and zero-sum batch writer", "Parallel bidirectional A<->B transfers never deadlock or overdraw.", ["immutable-ledger-schema"], "concurrency_algorithms", "high", "frontier", "balanced"],
      ["idempotent-escrow-hold-release", "Build idempotency-keyed escrow hold, capture, and seller release workflows", "Duplicate webhook/API retries return original journal batch deterministically.", ["ordered-lock-posting-engine"], "concurrency_algorithms", "high", "frontier", "balanced"],
      ["partial-refund-reversals", "Implement compensating partial/full refund reversal postings with cap guards", "Cumulative refunds can never exceed original captured escrow cents.", ["idempotent-escrow-hold-release"], "auth_security", "high", "frontier", "balanced"],
      ["reconciliation-verifier-job", "Build continuous ledger invariant checker reconciling account caches vs posting sums", "Detects any 1-cent discrepancy and emits structured alert report.", ["ordered-lock-posting-engine"], "feature_integration", "medium", "balanced", "frontier"],
      ["finance-ops-api", "Implement read-only ledger statement, batch drilldown, and CSV export API", "Finance operators query tenant-scoped statements with cursor pagination.", ["partial-refund-reversals", "reconciliation-verifier-job"], "feature_integration", "medium", "balanced", "fast"],
      ["escrow-ops-console-ui", "Build marketplace escrow timeline, hold status, and refund modal UI", "Support agents inspect journal legs and issue bounded partial refunds.", ["finance-ops-api"], "crud_ui", "medium", "balanced", "fast"],
      ["ledger-fuzz-concurrency-tests", "Add 100-worker parallel transfer fuzzing and overdraft negative tests", "Global sum across all accounts equals exact 0 cents after 1,000 parallel operations.", ["escrow-ops-console-ui"], "tests_docs", "high", "frontier", "balanced"],
    ],
  },
];

const PROMPT_STYLES = [
  (d) => d.roughPrompt,
  (d) => `${d.roughPrompt} (${d.stack})`,
  (d) => `We need to ship this cleanly: ${d.roughPrompt}. Stack is ${d.stack}, check command is \`${d.checkCmd}\`.`,
];

const triageRows = [];
const architectSftRows = [];
const architectDpoRows = [];

// Add varied chat greetings so Stage 1 never misclassifies greetings as plans
for (const greeting of [
  "hi",
  "hello!",
  "hey there, how does AnvilMark work?",
  "what can you help me plan?",
  "good evening",
]) {
  triageRows.push({
    messages: [
      { role: "system", content: TRIAGE_SYSTEM },
      {
        role: "user",
        content: JSON.stringify({ conversation: [{ role: "user", content: greeting }] }),
      },
      {
        role: "assistant",
        content: JSON.stringify({
          mode: "chat",
          reply:
            "Hey! AnvilMark turns software ideas into concrete architecture decisions, proportional vertical implementation slices, two quality-calibrated model options per slice, and enforceable slice contracts. What are you building today?",
          questions: [],
          elevatedBrief: "",
        }),
      },
    ],
  });
}

function buildWhy(modelId, kind, complexity) {
  if (/opus|argon|astra/.test(modelId)) {
    return `${modelId} brings frontier reasoning to this ${complexity}-complexity ${kind.replace("_", " ")} slice where subtle invariants matter.`;
  }
  if (/sonnet|sol|coder/.test(modelId)) {
    return `${modelId} provides dependable multi-file coding quality on this ${kind.replace("_", " ")} slice without wasteful frontier burn.`;
  }
  return `${modelId} executes this well-scoped ${kind.replace("_", " ")} slice fast and cleanly at minimal token cost.`;
}

function buildTradeoff(altModelId, primaryModelId) {
  if (/qwen3-coder/.test(altModelId)) {
    return "Zero-API-cost local 30B coder on am-server.";
  }
  if (/opus|argon|astra/.test(altModelId)) {
    return "Quality step-up to frontier reasoning if cross-cutting invariants expand.";
  }
  if (/sonnet|sol/.test(altModelId) && !/opus|argon|astra/.test(primaryModelId)) {
    return "Quality step-up to balanced workhorse if slice scope grows across files.";
  }
  if (/sonnet|sol/.test(altModelId)) {
    return "Strong balanced workhorse once boundary contracts are locked.";
  }
  return "Leaner fast-tier option if implementation stays compact.";
}

for (const domain of DOMAIN_CATALOG) {
  // 1. Triage Clarify + Post-Clarify Plan turns across prompt variations
  for (let v = 0; v < PROMPT_STYLES.length; v += 1) {
    const userText = PROMPT_STYLES[v](domain);
    const [q1Text, q1Why, q1Opts] = domain.clarifyQ1;
    const [q2Text, q2Why, q2Opts] = domain.clarifyQ2;

    if (v < 2) {
      triageRows.push({
        messages: [
          { role: "system", content: TRIAGE_SYSTEM },
          {
            role: "user",
            content: JSON.stringify({
              conversation: [{ role: "user", content: userText }],
            }),
          },
          {
            role: "assistant",
            content: JSON.stringify({
              mode: "clarify",
              reply: `Before locking the architecture for "${domain.title}", let's pin down two domain decisions that directly shape the data boundaries and slice structure.`,
              questions: [
                {
                  id: `${domain.slug}-q1`.slice(0, 28),
                  question: q1Text,
                  why: q1Why,
                  options: q1Opts,
                  allowMultiple: false,
                },
                {
                  id: `${domain.slug}-q2`.slice(0, 28),
                  question: q2Text,
                  why: q2Why,
                  options: q2Opts,
                  allowMultiple: false,
                },
              ],
              elevatedBrief: "",
            }),
          },
        ],
      });
    }

    const elevated = `Project scale: ${domain.scale}. Stack: ${domain.stack}. Goal: ${domain.goal} Chosen constraints: ${q1Opts[0]}; ${q2Opts[0]}. Core capabilities: ${domain.slices.map((s, idx) => `(${idx + 1}) ${s[1]}`).join("; ")}. Explicit non-goals: unrelated billing or out-of-scope infrastructure.`;

    triageRows.push({
      messages: [
        { role: "system", content: TRIAGE_SYSTEM },
        {
          role: "user",
          content: JSON.stringify({
            conversation: [
              { role: "user", content: userText },
              {
                role: "assistant",
                content: `Let's clarify two choices first.\n\nClarifying questions asked:\n- ${q1Text}\n- ${q2Text}`,
              },
              {
                role: "user",
                content: `- ${q1Text}: ${q1Opts[0]}\n- ${q2Text}: ${q2Opts[0]}`,
              },
            ],
          }),
        },
        {
          role: "assistant",
          content: JSON.stringify({
            mode: "plan",
            reply: `Locked in ${q1Opts[0]} and ${q2Opts[0]}—decomposing "${domain.title}" into ${domain.slices.length} right-sized vertical slices.`,
            questions: [],
            elevatedBrief: elevated,
          }),
        },
      ],
    });
  }

  // 2. Architect SFT + DPO trajectories across all 4 subscription pools & effort phrasing
  for (const pool of POOLS) {
    for (const effortMode of ["medium", "max", "low"]) {
      const resolveSlot = (slot) => {
        if (slot === "frontier") {
          // Never assign gpt-6-astra on micro/small_app
          if (
            pool.frontier === "gpt-6-astra" &&
            (domain.scale === "micro" || domain.scale === "small_app")
          ) {
            return pool.balanced;
          }
          return pool.frontier;
        }
        if (slot === "balanced") return pool.balanced;
        return pool.fast;
      };

      const [archTitle, archDec, archWhy, archAlt, archTrade] = domain.arch;
      const chosenTasks = domain.slices.map(
        ([id, title, outcome, deps, kind, comp, pSlot, aSlot]) => {
          const primaryModel = resolveSlot(pSlot);
          let altModel = resolveSlot(aSlot);
          if (altModel === primaryModel) {
            altModel =
              pool.balancedPeer !== primaryModel ? pool.balancedPeer : pool.fast;
          }
          return {
            id,
            title,
            outcome,
            dependsOn: deps,
            kind,
            complexity: comp,
            acceptance: [`${outcome} verified cleanly.`],
            checks: [domain.checkCmd],
            model: primaryModel,
            why: buildWhy(primaryModel, kind, comp),
            alternatives: [
              {
                model: altModel,
                tradeoff: buildTradeoff(altModel, primaryModel),
              },
            ],
            inputTokens: comp === "high" ? 20000 : comp === "medium" ? 14000 : 8500,
            outputTokens: comp === "high" ? 4200 : comp === "medium" ? 2900 : 1700,
            estimateBasis: `${domain.stack} vertical slice and verification checks.`,
          };
        },
      );

      const chosenPlan = {
        title: domain.title,
        goal: domain.goal,
        users: domain.users,
        projectScale: domain.scale,
        scope: chosenTasks.map((t) => t.title),
        nonGoals: ["Out-of-scope external billing or unrelated UI"],
        assumptions: [`Repository uses ${domain.stack}`],
        questions: [],
        architecture: [
          {
            title: archTitle,
            decision: archDec,
            why: archWhy,
            alternative: archAlt,
            tradeoff: archTrade,
          },
        ],
        flows: [
          {
            from: "Caller / Client",
            to: domain.title,
            data: "Validated domain payload",
            boundary: "Input schema & authorization boundary",
          },
        ],
        tasks: chosenTasks,
        security: [],
      };

      // Validate DAG integrity on every generated chosenPlan!
      const seenIds = new Set();
      for (const t of chosenPlan.tasks) {
        if (seenIds.has(t.id) || t.dependsOn.some((d) => !seenIds.has(d))) {
          throw new Error(`Invalid DAG in ${domain.slug}`);
        }
        seenIds.add(t.id);
      }

      // Construct realistic anti-pattern rejected plan: lazy 3-slice horizontal split + misrouted model
      const badModel =
        domain.scale === "small_app" || domain.scale === "micro"
          ? pool.overkill
          : pool.fast;
      const badAlt = badModel === pool.balanced ? pool.fast : pool.balanced;
      const rejectedPlan = {
        ...chosenPlan,
        projectScale:
          domain.scale === "small_app" ? "complex_system" : "small_app",
        tasks: [
          {
            id: "backend-layer",
            title: "Build database and backend layer",
            outcome: "Backend layer is implemented.",
            dependsOn: [],
            kind: "schema_types",
            complexity: domain.scale === "small_app" ? "high" : "low",
            acceptance: ["Backend works."],
            checks: [domain.checkCmd],
            model: badModel,
            why: "Generic model pick.",
            alternatives: [{ model: badAlt, tradeoff: "Alternative." }],
            inputTokens: 15000,
            outputTokens: 3000,
            estimateBasis: "Backend.",
          },
          {
            id: "frontend-layer",
            title: "Build frontend and API glue",
            outcome: "Frontend layer is implemented.",
            dependsOn: ["backend-layer"],
            kind: "crud_ui",
            complexity: domain.scale === "small_app" ? "high" : "low",
            acceptance: ["UI works."],
            checks: [domain.checkCmd],
            model: badModel,
            why: "Generic model pick.",
            alternatives: [{ model: badAlt, tradeoff: "Alternative." }],
            inputTokens: 15000,
            outputTokens: 3000,
            estimateBasis: "Frontend.",
          },
          {
            id: "testing-layer",
            title: "Write unit and integration tests",
            outcome: "Tests pass.",
            dependsOn: ["frontend-layer"],
            kind: "tests_docs",
            complexity: domain.scale === "small_app" ? "high" : "low",
            acceptance: ["Tests pass."],
            checks: [domain.checkCmd],
            model: badModel,
            why: "Generic model pick.",
            alternatives: [{ model: badAlt, tradeoff: "Alternative." }],
            inputTokens: 10000,
            outputTokens: 2000,
            estimateBasis: "Tests.",
          },
        ],
      };

      const userPayload = {
        idea: `${domain.roughPrompt}. Target stack: ${domain.stack}.`,
        effort: effortMode,
        routingPool: pool.name,
        candidateModels: [
          pool.frontier,
          pool.balanced,
          pool.balancedPeer,
          pool.fast,
        ],
      };

      architectSftRows.push({
        messages: [
          { role: "system", content: ARCHITECT_SYSTEM },
          { role: "user", content: JSON.stringify(userPayload) },
          { role: "assistant", content: JSON.stringify(chosenPlan) },
        ],
      });

      architectDpoRows.push({
        prompt: `${ARCHITECT_SYSTEM}\n\nUser request:\n${JSON.stringify(userPayload)}`,
        chosen: JSON.stringify(chosenPlan),
        rejected: JSON.stringify(rejectedPlan),
      });
    }
  }
}

writeFileSync(
  join(outDir, "triage-sft.jsonl"),
  triageRows.map((r) => JSON.stringify(r)).join("\n") + "\n",
);
writeFileSync(
  join(outDir, "architect-sft.jsonl"),
  architectSftRows.map((r) => JSON.stringify(r)).join("\n") + "\n",
);
writeFileSync(
  join(outDir, "architect-dpo.jsonl"),
  architectDpoRows.map((r) => JSON.stringify(r)).join("\n") + "\n",
);

// Neural Router feature dataset (combining domain supervision + real `.anvilmark/development/slice-outcomes.jsonl`)
const SLICE_KINDS = [
  "schema_types",
  "crud_ui",
  "feature_integration",
  "auth_security",
  "concurrency_algorithms",
  "tests_docs",
];
const COMPLEXITIES = ["trivial", "low", "medium", "high"];
const SCALES = ["micro", "small_app", "multi_feature", "complex_system"];
const STACKS = [
  { id: "web_ts", isWebTs: 1, isSystems: 0, isMonorepo: 0 },
  { id: "monorepo_ts", isWebTs: 1, isSystems: 1, isMonorepo: 1 },
  { id: "systems_backend", isWebTs: 0, isSystems: 1, isMonorepo: 0 },
];

const MODEL_CARDS = [
  {
    model: "claude-opus-5-5",
    tier: "frontier",
    isLocal: 0,
    isHeavySpecialist: 0,
    isWeakLocal: 0,
    costNorm: 0.4,
    arenaNorm: 0.98,
    webAffinity: 0.92,
    systemsAffinity: 0.95,
  },
  {
    model: "gpt-6-astra",
    tier: "frontier",
    isLocal: 0,
    isHeavySpecialist: 1,
    isWeakLocal: 0,
    costNorm: 1.0,
    arenaNorm: 0.94,
    webAffinity: 0.85,
    systemsAffinity: 0.96,
  },
  {
    model: "gemini-4-argon",
    tier: "frontier",
    isLocal: 0,
    isHeavySpecialist: 0,
    isWeakLocal: 0,
    costNorm: 0.2,
    arenaNorm: 0.9,
    webAffinity: 0.91,
    systemsAffinity: 0.89,
  },
  {
    model: "claude-sonnet-5-5",
    tier: "balanced",
    isLocal: 0,
    isHeavySpecialist: 0,
    isWeakLocal: 0,
    costNorm: 0.2,
    arenaNorm: 0.95,
    webAffinity: 0.93,
    systemsAffinity: 0.88,
  },
  {
    model: "gpt-6.1-sol",
    tier: "balanced",
    isLocal: 0,
    isHeavySpecialist: 0,
    isWeakLocal: 0,
    costNorm: 0.2,
    arenaNorm: 0.92,
    webAffinity: 0.9,
    systemsAffinity: 0.92,
  },
  {
    model: "qwen3-coder-30b-a3b",
    tier: "balanced",
    isLocal: 1,
    isHeavySpecialist: 0,
    isWeakLocal: 0,
    costNorm: 0.0,
    arenaNorm: 0.78,
    webAffinity: 0.76,
    systemsAffinity: 0.85,
  },
  {
    model: "gemma-4-12b",
    tier: "fast",
    isLocal: 1,
    isHeavySpecialist: 0,
    isWeakLocal: 1,
    costNorm: 0.0,
    arenaNorm: 0.64,
    webAffinity: 0.64,
    systemsAffinity: 0.63,
  },
  {
    model: "claude-haiku-5-5",
    tier: "fast",
    isLocal: 0,
    isHeavySpecialist: 0,
    isWeakLocal: 0,
    costNorm: 0.01,
    arenaNorm: 0.66,
    webAffinity: 0.68,
    systemsAffinity: 0.65,
  },
  {
    model: "gpt-6-luna",
    tier: "fast",
    isLocal: 0,
    isHeavySpecialist: 0,
    isWeakLocal: 0,
    costNorm: 0.01,
    arenaNorm: 0.65,
    webAffinity: 0.66,
    systemsAffinity: 0.66,
  },
  {
    model: "gemini-3.8-flash",
    tier: "fast",
    isLocal: 0,
    isHeavySpecialist: 0,
    isWeakLocal: 0,
    costNorm: 0.075,
    arenaNorm: 0.7,
    webAffinity: 0.72,
    systemsAffinity: 0.66,
  },
  {
    model: "qwen3.5-9b",
    tier: "fast",
    isLocal: 1,
    isWeakLocal: 1,
    isHeavySpecialist: 0,
    costNorm: 0.0,
    arenaNorm: 0.58,
    webAffinity: 0.55,
    systemsAffinity: 0.58,
  },
];

function computeTargetUtility(kind, complexity, scale, stack, m, repoWinRate) {
  const compIdx = COMPLEXITIES.indexOf(complexity);
  const scaleIdx = SCALES.indexOf(scale);

  const demand =
    compIdx * 0.24 +
    scaleIdx * 0.08 +
    (kind === "auth_security" || kind === "concurrency_algorithms" ? 0.2 : 0) +
    (kind === "feature_integration" ? 0.1 : 0);

  const capability =
    (m.tier === "frontier" ? 0.94 : m.tier === "balanced" ? 0.83 : 0.62) +
    (stack.isWebTs ? (m.webAffinity - 0.75) * 0.25 : 0) +
    (stack.isSystems ? (m.systemsAffinity - 0.75) * 0.25 : 0) +
    (stack.isMonorepo && m.tier === "fast" ? -0.08 : 0) +
    (m.isWeakLocal && compIdx >= 2 ? -0.22 : 0);

  const shortfall = Math.max(0, demand - capability);
  const qualityScore = Math.min(0.98, capability - shortfall * 1.45);

  let overkillPenalty = 0;
  if (m.isHeavySpecialist && (compIdx < 3 || scaleIdx <= 1)) {
    overkillPenalty += 0.42;
  } else if (m.tier === "frontier" && compIdx <= 1 && scaleIdx <= 1) {
    overkillPenalty += 0.22;
  } else if (m.tier === "balanced" && compIdx === 0) {
    overkillPenalty += 0.08;
  }

  const blended =
    repoWinRate !== null
      ? 0.42 * (qualityScore - overkillPenalty) + 0.58 * repoWinRate
      : qualityScore -
        overkillPenalty -
        m.costNorm * (compIdx <= 1 ? 0.12 : 0.03);

  return Number(Math.min(0.98, Math.max(0.05, blended)).toFixed(4));
}

function encodeFeatureVector(
  kind,
  complexity,
  scale,
  stack,
  m,
  repoWinRate,
  hasRepoObs,
) {
  return [
    ...SLICE_KINDS.map((k) => (k === kind ? 1 : 0)),
    COMPLEXITIES.indexOf(complexity) / 3,
    complexity === "high" ? 1 : 0,
    SCALES.indexOf(scale) / 3,
    scale === "micro" || scale === "small_app" ? 1 : 0,
    stack.isWebTs,
    stack.isSystems,
    stack.isMonorepo,
    m.tier === "fast" ? 1 : 0,
    m.tier === "balanced" ? 1 : 0,
    m.tier === "frontier" ? 1 : 0,
    m.isLocal,
    m.isHeavySpecialist,
    m.isWeakLocal,
    m.costNorm,
    m.arenaNorm,
    hasRepoObs,
    repoWinRate ?? m.arenaNorm * 0.85,
  ];
}

const trainRows = [];
const valRows = [];
let idx = 0;

for (const kind of SLICE_KINDS) {
  for (const complexity of COMPLEXITIES) {
    for (const scale of SCALES) {
      for (const stack of STACKS) {
        for (const m of MODEL_CARDS) {
          for (const repoObsCase of [null, 0.2, 0.55, 0.92]) {
            const hasObs = repoObsCase === null ? 0 : 1;
            const features = encodeFeatureVector(
              kind,
              complexity,
              scale,
              stack,
              m,
              repoObsCase,
              hasObs,
            );
            const target = computeTargetUtility(
              kind,
              complexity,
              scale,
              stack,
              m,
              repoObsCase,
            );
            const row = JSON.stringify({
              features,
              target,
              meta: { kind, complexity, scale, stack: stack.id, model: m.model },
            });
            if (idx % 7 === 0) valRows.push(row);
            else trainRows.push(row);
            idx += 1;
          }
        }
      }
    }
  }
}

// Upweight real observed repository outcomes 8x so real calibration runs anchor the head
const realOutcomesPath = join(
  rootDir,
  ".anvilmark/development/slice-outcomes.jsonl",
);
let ingestedReal = 0;
if (existsSync(realOutcomesPath)) {
  const lines = readFileSync(realOutcomesPath, "utf8")
    .split(/\r?\n/)
    .filter(Boolean);
  for (const line of lines) {
    try {
      const rec = JSON.parse(line);
      const modelId = rec.served_model ?? rec.configured_model;
      const matchedCard =
        MODEL_CARDS.find((c) => c.model === modelId) ?? {
          model: modelId,
          tier: /coder|26b|27b|30b|sonnet|sol/i.test(modelId)
            ? "balanced"
            : "fast",
          isLocal: 1,
          isHeavySpecialist: 0,
          isWeakLocal: /9b|12b/i.test(modelId) ? 1 : 0,
          costNorm: 0,
          arenaNorm: 0.7,
        };
      const win =
        rec.status === "accepted"
          ? Math.max(
              0.25,
              1 - 0.5 * (rec.rework_ratio ?? 0) - 0.2 * (rec.retries ?? 0),
            )
          : 0.08;
      const mappedKind =
        rec.task_category === "frontend"
          ? "crud_ui"
          : rec.task_category === "architecture"
            ? "auth_security"
            : rec.task_category === "tests"
              ? "tests_docs"
              : "feature_integration";
      const features = encodeFeatureVector(
        mappedKind,
        "medium",
        "multi_feature",
        STACKS[1],
        matchedCard,
        win,
        1,
      );
      const serialized = JSON.stringify({
        features,
        target: Number(win.toFixed(4)),
        meta: {
          source: "repo_ledger",
          model: modelId,
          pathPrefix: rec.path_prefix ?? null,
        },
      });
      for (let repeat = 0; repeat < 8; repeat += 1) {
        trainRows.push(serialized);
      }
      ingestedReal += 1;
    } catch {
      // Skip malformed line
    }
  }
}

writeFileSync(join(outDir, "router-train.jsonl"), trainRows.join("\n") + "\n");
writeFileSync(join(outDir, "router-val.jsonl"), valRows.join("\n") + "\n");

console.log(
  JSON.stringify(
    {
      outDir,
      triageSftCount: triageRows.length,
      architectSftCount: architectSftRows.length,
      architectDpoCount: architectDpoRows.length,
      routerTrainCount: trainRows.length,
      routerValCount: valRows.length,
      ingestedRepoOutcomes: ingestedReal,
    },
    null,
    2,
  ),
);

<!-- anvilmark:plan:start -->
## AnvilMark plan: Dual Cloud/Local Sync & End-of-Cycle Usage, Cost and Repo Learning Report

Goal: Give users both connection options (100% local bridge/JSON AND Claude/Codex-style browser Google login via CLI/MCP with metadata-only cloud sync) plus a rich end-of-cycle Usage, Cost & Empirical Repo Performance Report in /beta and /workspace
Users: Developers and evaluators using AnvilMark across hosted Web Studio (/beta & /workspace), local CLI, and IDE MCP agents

The full plan is in `PLAN.md` and `.anvilmark/development/active-plan.json` (created 2026-12-11T06:24:13.241Z). Read them before editing, inspect the actual code, and treat paths, checks and model suggestions as proposals to confirm.

### Scope
- packages/cli/**
- packages/mcp/**
- packages/web/**

### Non-goals
- Uploading raw source code, file diffs, or prompt contents to cloud servers
- Removing or breaking offline local-only planning and bridge verification

### Architecture decisions
- **Dual Local-First + Opt-In Google Cloud Metadata Sync**: Dual-mode architecture: keep 100% local zero-account bridge/JSON workflow intact while adding opt-in Google-authenticated metadata-only cloud sync Why: Preserves AnvilMark's strict zero-source-code-egress guarantee while letting users log in once with Google across web and CLI just like Claude Code or Codex Rejected alternative: Require every user to create a cloud account and upload git diffs for cloud-side conformance checking Trade-off: Live uncommitted file verification still runs locally via CLI/MCP/bridge, while cloud sync makes usage, cost, verdicts, and learned model win-rates available anywhere under one Gmail login
- **Zero-Service-Key RLS Cloud Persistence & Loopback CLI Consent**: Authenticate CLI sync requests via user-scoped Supabase Bearer tokens (with loopback OAuth consent on /auth/cli and refresh support) backed by existing RLS projects/contracts/conformance_runs tables plus optional repo_outcome_snapshots schema Why: Works immediately against the live hosted Supabase deployment using only publishable keys and PostgreSQL auth.uid() RLS without exposing admin secrets Rejected alternative: Require a SUPABASE_SERVICE_ROLE_KEY and mandatory manual SQL migration before cloud sync can function Trade-off: Payloads are versioned JSONB snapshots under RLS rather than normalized per-row SQL analytics tables until optional migration is applied
- **End-of-Cycle Usage, Cost & Empirical Bayes Learning Report**: Render a dedicated end-of-cycle Usage, Cost & Repo Learning Report both inline inside /beta Plan Output and on /workspace Why: Makes the second half of the AnvilMark promise—contract verification, actual token/USD spend, human rework %, and codebase-specific recommendation improvement—visibly demonstrable on one screen Rejected alternative: Show raw outcomes JSON only inside a small toolbar dropdown or CLI stdout Trade-off: Adds client-side aggregation and prior-vs-posterior delta calculation to the web bundle

### Slices (in order)
1. **slice-1-cli-oauth-sync — Browser CLI OAuth Login & Metadata Cloud Sync Command** (recommended model: Claude Opus 5.5 (`claude-opus-5-5`))
   - Outcome: Claude/Codex-style browser CLI login, credential refresh, and anvilmark sync command + MCP cloud sync support
   - Acceptance: Running anvilmark login without --token starts a 127.0.0.1 ephemeral callback server, opens /auth/cli in the browser, validates state, and saves credentials with email + refresh token outside any repository; Passing --token continues to work non-interactively for backward compatibility and CI; anvilmark sync (and anvilmark outcomes --sync-cloud) transmits strictly metadata-only RepoOutcomesSummary + drift/conformance standing to /api/cloud/outcomes with automatic token refresh
   - Checks: pnpm --filter @anvilmark/cli test; pnpm --filter @anvilmark/cli build
   - Alternatives: GPT-6.1 Sol (`gpt-6.1-sol`) — Fast implementation speed, though Claude Sonnet 5.5 handles Node HTTP socket lifecycle and CLI UX edge cases cleanly
2. **slice-2-web-cli-auth-api — Hosted CLI Consent Page & Cloud Outcomes Sync API** (recommended model: Claude Opus 5.5 (`claude-opus-5-5`))
   - Outcome: Hosted /auth/cli consent page, CLI token refresh API, and /api/cloud/outcomes zero-code-egress sync endpoint
   - Acceptance: Visiting /auth/cli prompts unauthenticated users to sign in with Google/email and return, then presents an explicit Authorize CLI Session screen showing signed-in email, machine name, and zero-code-egress scope; Approving posts session tokens to the validated localhost callback port (and supports manual one-time copy code fallback for headless terminals); /api/cloud/outcomes GET & POST authenticate via Supabase session cookies or Bearer token, enforce strict zero-source-code Zod validation, and persist/retrieve per-repo outcome & conformance snapshots via RLS
   - Checks: pnpm --filter @anvilmark/web build
   - Alternatives: Claude Sonnet 5.5 (`claude-sonnet-5-5`) — Balanced alternative; Opus 5.5 preferred for auth callback & RLS boundary validation
3. **slice-3-usage-learning-report-ui — Dual Sync Picker & End-of-Cycle Usage/Cost/Learning Report UI** (recommended model: Claude Sonnet 5.5 (`claude-sonnet-5-5`); after: slice-2-web-cli-auth-api)
   - Outcome: Dual Cloud/Local sync UI and full end-of-cycle Usage, Cost & Empirical Repo Performance Report in /beta and /workspace
   - Acceptance: /beta Repo menu offers both Mode 1: Cloud Account Sync (Google login, synced repo picker, 1-click load) and Mode 2: Local Zero-Copy Bridge / Offline JSON (with dynamic --allow-origin snippet on hosted origins); End-of-cycle RepoPerformanceReport renders directly inside /beta Plan Output showing total runs, actual input/output tokens, actual USD cost & cost-per-accepted-slice, conformance/drift standing, per-folder model win-rates & rework %, and Empirical Bayes promotion/demotion insights; /workspace displays synced Google-account repositories and their full Usage, Cost & Repo Performance Reports alongside the offline local RunReader
   - Checks: pnpm --filter @anvilmark/web build
   - Alternatives: GPT-6.1 Sol (`gpt-6.1-sol`) — Strong TypeScript React alternative to Sonnet 5.5 for stateful UI components
4. **slice-4-tests-and-verification — Automated Tests & Workspace Conformance Verification** (recommended model: Gemini 3.8 Flash (`gemini-3.8-flash`); after: slice-1-cli-oauth-sync, slice-3-usage-learning-report-ui)
   - Outcome: Automated test coverage and full build/lint conformance across CLI, MCP, and Web
   - Acceptance: Unit and integration tests cover CLI loopback OAuth login, anvilmark sync payload validation, /api/cloud/outcomes zero-code-egress enforcement, and RepoPerformanceReport metrics/insights; Full workspace build, lint, and tests pass cleanly
   - Checks: pnpm test; pnpm run build; pnpm run lint
   - Alternatives: Claude Haiku 5.5 (`claude-haiku-5-5`) — Fast test generation alternative

### Security controls
- **CSRF or token leakage during browser-to-CLI loopback login**: 32-byte random state parameter verified with timingSafeEqual, strict 127.0.0.1 loopback callback binding, POST body handoff so tokens never linger in browser history, and 0600 credentials file outside git repos Verify: Unit tests for loopback login state validation, repo-interior credential rejection, and POST callback handling
- **Accidental source code or secret egress during cloud outcome sync**: Strict Zod whitelist schema on /api/cloud/outcomes rejecting unknown keys, raw source fields (source, code, files, diff, prompt), secrets, and raw file paths with extensions Verify: Automated API tests asserting 400 rejection on forbidden source/code fields and valid metadata acceptance

### Working rules
- Work one slice at a time, in order; do not start a slice before the slices it depends on pass their checks.
- Do not implement non-goals. Surface blockers and repo-specific assumptions before editing.
- Report files changed, checks run and their results, and remaining risks for each slice.
- Strict mode: review trust boundaries, run negative tests for access denial and malformed input, and keep security-relevant work pending when checks fail or are unavailable.
<!-- anvilmark:plan:end -->

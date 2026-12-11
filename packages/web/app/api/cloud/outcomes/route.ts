import {
  createClient as createSupabaseClient,
  type SupabaseClient,
  type User,
} from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import {
  CLOUD_OUTCOMES_SCHEMA_VERSION,
  CloudOutcomesSyncPayloadSchema,
  findForbiddenEgressField,
  type SyncedRepoRecord,
} from "../../../../lib/cloud-outcomes";
import { getSupabaseConfig } from "../../../../lib/supabase/config";
import { createClient as createServerCookieClient } from "../../../../lib/supabase/server";

async function resolveAuthenticatedSupabase(request: Request): Promise<{
  supabase: SupabaseClient | null;
  user: User | null;
  configured: boolean;
}> {
  const config = getSupabaseConfig();
  if (!config) {
    return { supabase: null, user: null, configured: false };
  }

  const authHeader = request.headers.get("authorization");
  if (authHeader && /^Bearer\s+/i.test(authHeader)) {
    const token = authHeader.replace(/^Bearer\s+/i, "").trim();
    if (token && token !== "anon_cli_session") {
      const tokenClient = createSupabaseClient(config.url, config.publicKey, {
        global: {
          headers: { Authorization: `Bearer ${token}` },
        },
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
      });
      const {
        data: { user },
      } = await tokenClient.auth.getUser(token);
      if (user) {
        return { supabase: tokenClient, user, configured: true };
      }
    }
  }

  const cookieClient = await createServerCookieClient();
  if (cookieClient) {
    const {
      data: { user },
    } = await cookieClient.auth.getUser();
    if (user) {
      return { supabase: cookieClient, user, configured: true };
    }
  }

  return { supabase: null, user: null, configured: true };
}

export async function GET(request: Request) {
  const { supabase, user, configured } =
    await resolveAuthenticatedSupabase(request);

  if (!configured) {
    return NextResponse.json(
      { ok: false, configured: false, records: [] },
      { status: 200, headers: { "Cache-Control": "private, no-store" } },
    );
  }

  if (!supabase || !user) {
    return NextResponse.json(
      {
        error:
          "Sign in with your Google / AnvilMark account to view synced repository outcomes.",
      },
      { status: 401, headers: { "Cache-Control": "private, no-store" } },
    );
  }

  const { searchParams } = new URL(request.url);
  const repoFilter = searchParams.get("repo")?.trim().toLowerCase() || null;

  const { data, error } = await supabase
    .from("contracts")
    .select(
      "id, project_id, schema_version, raw_contract_json, created_at, projects!inner(id, name, user_id)",
    )
    .eq("schema_version", CLOUD_OUTCOMES_SCHEMA_VERSION)
    .order("created_at", { ascending: false })
    .limit(60);

  if (error) {
    return NextResponse.json(
      { error: error.message },
      { status: 400, headers: { "Cache-Control": "private, no-store" } },
    );
  }

  const countByRepo = new Map<string, number>();
  const latestByRepo = new Map<string, SyncedRepoRecord>();

  for (const row of data ?? []) {
    const parsed = CloudOutcomesSyncPayloadSchema.safeParse(
      row.raw_contract_json,
    );
    if (!parsed.success) continue;
    const key = parsed.data.repoName.toLowerCase();
    if (repoFilter && key !== repoFilter) continue;

    countByRepo.set(key, (countByRepo.get(key) ?? 0) + 1);
    if (!latestByRepo.has(key)) {
      latestByRepo.set(key, {
        projectId: String(row.project_id),
        repoName: parsed.data.repoName,
        syncedAt: parsed.data.syncedAt,
        snapshotCount: 1,
        payload: parsed.data,
      });
    }
  }

  const records: SyncedRepoRecord[] = [...latestByRepo.entries()].map(
    ([key, rec]) => ({
      ...rec,
      snapshotCount: countByRepo.get(key) ?? 1,
    }),
  );

  return NextResponse.json(
    {
      ok: true,
      email: user.email ?? null,
      records,
    },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}

export async function POST(request: Request) {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Expected a valid JSON payload." },
      { status: 400, headers: { "Cache-Control": "private, no-store" } },
    );
  }

  // Enforce zero-source-code egress BEFORE anything else so even unauthenticated
  // tests or misconfigured clients receive an immediate policy rejection.
  const forbiddenField = findForbiddenEgressField(rawBody);
  if (forbiddenField) {
    return NextResponse.json(
      {
        error: `Source code, prompt, or diff egress is strictly prohibited by ANVILMARK telemetry policy (rejected field: "${forbiddenField}").`,
      },
      { status: 400, headers: { "Cache-Control": "private, no-store" } },
    );
  }

  const validated = CloudOutcomesSyncPayloadSchema.safeParse(rawBody);
  if (!validated.success) {
    return NextResponse.json(
      {
        error: "Invalid metadata outcomes payload.",
        issues: validated.error.issues.slice(0, 5).map((i) => ({
          path: i.path.join("."),
          message: i.message,
        })),
      },
      { status: 400, headers: { "Cache-Control": "private, no-store" } },
    );
  }

  const { supabase, user, configured } =
    await resolveAuthenticatedSupabase(request);

  if (!configured) {
    return NextResponse.json(
      { error: "Supabase cloud sync is not configured on this server." },
      { status: 503, headers: { "Cache-Control": "private, no-store" } },
    );
  }

  if (!supabase || !user) {
    return NextResponse.json(
      {
        error:
          "Unauthorized: run `anvilmark login` to sign in with your Google / AnvilMark account first.",
      },
      { status: 401, headers: { "Cache-Control": "private, no-store" } },
    );
  }

  const payload = validated.data;
  const conformanceStatus =
    payload.verification.driftStatus === "drifted" ||
    !payload.verification.guardrailsPassed
      ? "drift_detected"
      : payload.verification.hasActivePlan
        ? "verified"
        : "pending_ratification";

  // 1. Find or create user's RLS project entry for this repository
  const { data: existingProjects, error: findError } = await supabase
    .from("projects")
    .select("id")
    .eq("user_id", user.id)
    .eq("name", payload.repoName)
    .limit(1);

  if (findError) {
    return NextResponse.json(
      { error: `Failed to inspect projects: ${findError.message}` },
      { status: 500, headers: { "Cache-Control": "private, no-store" } },
    );
  }

  const totalTokens =
    payload.usageTotals.totalInputTokens +
    payload.usageTotals.totalOutputTokens;
  const summaryDescription = `${payload.usageTotals.totalRuns} runs · ${totalTokens.toLocaleString("en-US")} tokens · $${payload.usageTotals.totalObservedUsd.toFixed(4)} observed`;

  let projectId: string;
  if (existingProjects && existingProjects.length > 0 && existingProjects[0]) {
    projectId = String(existingProjects[0].id);
    await supabase
      .from("projects")
      .update({
        branch: payload.branch,
        conformance_status: conformanceStatus,
        boundaries_count: payload.verification.driftFindingsCount,
        description: summaryDescription,
        updated_at: payload.syncedAt,
      })
      .eq("id", projectId);
  } else {
    const { data: createdProject, error: createError } = await supabase
      .from("projects")
      .insert({
        user_id: user.id,
        name: payload.repoName,
        repo_url: `local://${payload.repoName}`,
        branch: payload.branch,
        contract_version: CLOUD_OUTCOMES_SCHEMA_VERSION,
        target_hardware:
          payload.languages.slice(0, 3).join(", ") || "Local Repository",
        conformance_status: conformanceStatus,
        boundaries_count: payload.verification.driftFindingsCount,
        description: summaryDescription,
      })
      .select("id")
      .single();

    if (createError || !createdProject) {
      return NextResponse.json(
        {
          error: `Failed to register repository in cloud workspace: ${createError?.message ?? "unknown error"}`,
        },
        { status: 500, headers: { "Cache-Control": "private, no-store" } },
      );
    }
    projectId = String(createdProject.id);
  }

  // 2. Append versioned metadata-only outcomes snapshot under RLS
  const { error: contractError } = await supabase.from("contracts").insert({
    project_id: projectId,
    schema_version: CLOUD_OUTCOMES_SCHEMA_VERSION,
    raw_contract_json: payload,
    approval_hash: payload.verification.planSha256,
  });

  if (contractError) {
    return NextResponse.json(
      { error: `Failed to store outcomes snapshot: ${contractError.message}` },
      { status: 500, headers: { "Cache-Control": "private, no-store" } },
    );
  }

  // 3. Record concise audit stream entry (policy-safe characters only, no file paths)
  const runStatus: "pass" | "fail" | "warn" =
    conformanceStatus === "drift_detected"
      ? "fail"
      : conformanceStatus === "verified"
        ? "pass"
        : "warn";
  const safeDetails =
    `Synced ${payload.usageTotals.totalRuns} runs (${payload.usageTotals.acceptedFirstPassRuns} first-pass) ` +
    `${totalTokens} tokens USD ${payload.usageTotals.totalObservedUsd.toFixed(4)} drift ${payload.verification.driftStatus}`.slice(
      0,
      480,
    );

  await supabase.from("conformance_runs").insert({
    project_id: projectId,
    commit_sha: payload.commitSha.slice(0, 12),
    agent_trigger: "CLI/MCP Cloud Sync (anvilmark sync)",
    status: runStatus,
    details: safeDetails,
  });

  return NextResponse.json(
    {
      ok: true,
      projectId,
      repoName: payload.repoName,
      syncedAt: payload.syncedAt,
      email: user.email ?? undefined,
    },
    { status: 201, headers: { "Cache-Control": "private, no-store" } },
  );
}

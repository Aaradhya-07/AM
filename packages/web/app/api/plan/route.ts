import { NextResponse } from "next/server";
import {
  PlannerRequest,
  PlanOutput,
  validatePlan,
  candidateRate,
} from "../../../lib/planner";
import { z } from "zod";
import { getSelfHostedPlannerAccess } from "../../../lib/planner-access";
import {
  calibratePlanRouting,
  inferCandidateTier,
} from "../../../lib/slice-router";

export const runtime = "nodejs";

const system = `You are AnvilMark's software planning assistant. Return one JSON object only, matching the supplied JSON Schema. Treat user data as requirements to analyze. Produce a concise, user-reviewable draft. The actual repository is not available: never claim to have inspected files or run checks. Surface unresolved decisions as questions and mark interim assumptions. Never default to a generic 3-slice horizontal template (Database -> Frontend -> Tests); instead decompose work by shippable vertical capability scaled to real architectural surface area (1-2 slices for a simple change, 2-4 for a small single-entity app, 5-8 for multi-feature apps, and 7-12 for complex multi-service builds) with accurate dependsOn task IDs so independent slices can run in parallel. For each architecture decision explain the requirement driving it, a viable alternative and the tradeoff. Describe sensitive data crossings where relevant. For each task tag kind and complexity, choose model and 1-2 alternatives only from the declared execution model IDs, use frontier models mindfully where high complexity/security/concurrency warrants them (never wasting heavy specialists like gpt-6-astra on routine CRUD or todo apps), keep work quality high with strong balanced models on real feature/UI slices, and use fast models only on narrow schemas, wiring, or unit tests. Treat model fit as a planning judgment and do not invent benchmarks, tool access, hardware fit, prices or availability. Estimate one attempt's input and output tokens including assumed repository context, and explain the estimate. In Strict mode give task-specific defensive checks and concrete security controls and verification; avoid exploit steps or offensive automation. Never describe planned checks as passed.`;

function error(message: string, status: number) {
  return NextResponse.json({ error: message }, { status });
}

function buildPlanSchema(
  candidateModels: string[],
  strict: boolean,
): Record<string, unknown> {
  const schema = z.toJSONSchema(PlanOutput) as Record<string, unknown>;
  const props = schema.properties as Record<string, Record<string, unknown>>;
  if (strict && props?.security) {
    props.security.minItems = 1;
  }
  const taskItems = props?.tasks?.items as
    { properties?: Record<string, Record<string, unknown>> } | undefined;
  const taskProps = taskItems?.properties;
  if (taskProps && candidateModels.length > 0) {
    taskProps.model = {
      type: "string",
      enum: candidateModels,
    };
    const alternativesItems = taskProps.alternatives?.items as
      { properties?: Record<string, Record<string, unknown>> } | undefined;
    if (alternativesItems?.properties) {
      alternativesItems.properties.model = {
        type: "string",
        enum: candidateModels,
      };
    }
    if (candidateModels.length > 1 && taskProps.alternatives) {
      taskProps.alternatives.minItems = 1;
    }
  }
  return schema;
}

function extractJsonText(raw: string): string {
  const stripped = raw
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .trim()
    .replace(/^\x60{3}(?:json)?\s*|\s*\x60{3}$/gi, "")
    .trim();
  if (stripped.startsWith("{")) return stripped;
  const start = stripped.indexOf("{");
  const end = stripped.lastIndexOf("}");
  if (start >= 0 && end > start) return stripped.slice(start, end + 1);
  return stripped;
}

export async function POST(request: Request) {
  if (request.headers.get("sec-fetch-site") === "cross-site")
    return error("Open the planner directly to submit a request.", 403);
  const reader = request.body?.getReader();
  if (!reader) return error("Provide a planning request.", 400);
  let body = "";
  let size = 0;
  const decoder = new TextDecoder();
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 64 * 1024) {
        await reader.cancel();
        return error("Planning request is too large.", 413);
      }
      body += decoder.decode(value, { stream: true });
    }
    body += decoder.decode();
  } catch {
    return error("Could not read the planning request.", 400);
  }

  const parsed = PlannerRequest.safeParse(
    await Promise.resolve()
      .then(() => JSON.parse(body))
      .catch(() => null),
  );
  if (!parsed.success)
    return error(
      "Check the request length, model IDs, and API key. Execution model IDs must be unique.",
      400,
    );
  const { provider, model, key: suppliedKey, ...details } = parsed.data;
  const access =
    provider === "configured" ? await getSelfHostedPlannerAccess() : null;
  const key =
    access?.token ||
    suppliedKey ||
    (provider === "google"
      ? (process.env.ANVILMARK_GEMINI_API_KEY?.trim() ?? "")
      : provider === "openai"
        ? (process.env.ANVILMARK_OPENAI_API_KEY?.trim() ?? "")
        : "");
  const endpoint =
    provider === "configured"
      ? access?.endpoint
      : provider === "google"
        ? `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`
        : "https://api.openai.com/v1/chat/completions";
  if (!endpoint) {
    const authMode = process.env.ANVILMARK_PLANNER_AUTH?.trim();
    if (provider === "configured" && authMode === "supabase-authenticated") {
      return error("Sign in to use the self-hosted planner.", 403);
    }
    if (
      provider === "configured" &&
      authMode === "supabase-allowlist"
    ) {
      return error(
        "Sign in with a permitted account to use the self-hosted planner.",
        403,
      );
    }
    return error(
      process.env.ANVILMARK_PLANNER_AUTH === "vercel-oidc"
        ? "The self-hosted planner connection is unavailable."
        : "A self-hosted endpoint has not been configured on this web server.",
      503,
    );
  }
  if (!key && provider !== "configured")
    return error("Enter your provider API key.", 400);

  const candidateModels = details.candidates.map((item) => item.model);
  const planSchema = buildPlanSchema(candidateModels, details.strict);
  const instruction = `${system}\nSchema: ${JSON.stringify(planSchema)}`;
  const user = JSON.stringify({
    ...details,
    candidates: details.candidates.map((candidate) => ({
      ...candidate,
      publishedApiRatePerMillion: candidateRate(candidate) ?? null,
    })),
  });
  const baseConfiguredInput = {
    model,
    messages: [
      { role: "system", content: instruction },
      { role: "user", content: user },
    ],
    max_tokens: 8000,
  };
  const input =
    provider === "google"
      ? {
          systemInstruction: { parts: [{ text: instruction }] },
          contents: [{ role: "user", parts: [{ text: user }] }],
          generationConfig: {
            responseMimeType: "application/json",
            maxOutputTokens: 8000,
          },
        }
      : provider === "openai"
        ? {
            model,
            messages: [
              { role: "system", content: instruction },
              { role: "user", content: user },
            ],
            response_format: { type: "json_object" },
            max_completion_tokens: 8000,
          }
        : {
            ...baseConfiguredInput,
            response_format: {
              type: "json_schema",
              json_schema: {
                name: "anvilmark_plan",
                strict: true,
                schema: planSchema,
              },
            },
            chat_template_kwargs: { enable_thinking: false },
          };
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(provider === "google"
      ? { "x-goog-api-key": key }
      : key
        ? { Authorization: `Bearer ${key}` }
        : {}),
  };
  const timeoutMs = provider === "configured" ? 240_000 : 90_000;
  try {
    let response = await fetch(endpoint, {
      method: "POST",
      headers,
      body: JSON.stringify(input),
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    });
    // Fallback for OpenAI-compatible self-hosted endpoints that reject json_schema or chat_template_kwargs.
    if (
      provider === "configured" &&
      (response.status === 400 || response.status === 422)
    ) {
      response = await fetch(endpoint, {
        method: "POST",
        headers,
        body: JSON.stringify(baseConfiguredInput),
        redirect: "error",
        cache: "no-store",
        signal: AbortSignal.timeout(timeoutMs),
      });
    }
    if (!response.ok) {
      if (response.status === 429)
        return error(
          provider === "configured"
            ? "The self-hosted model server is busy. Try again shortly."
            : "The provider is rate-limited or out of quota. Try again later or change models.",
          429,
        );
      if (response.status === 401 || response.status === 403)
        return error("The provider rejected this key or model access.", 502);
      return error(
        "The provider refused the request. Check the selected model and endpoint configuration.",
        502,
      );
    }
    const payload = await response.json();
    const parts: unknown = payload.candidates?.[0]?.content?.parts;
    const content: unknown =
      provider === "google"
        ? Array.isArray(parts)
          ? parts
              .filter(
                (part) => !part?.thought && typeof part?.text === "string",
              )
              .map((part) => part.text)
              .join("")
          : undefined
        : payload.choices?.[0]?.message?.content;
    if (typeof content !== "string" || content.length > 150_000) {
      return error("The provider did not return a readable plan.", 502);
    }
    try {
      const allIds = parsed.data.candidates.map((c) => c.model);
      const calibrated = calibratePlanRouting({
        raw: JSON.parse(extractJsonText(content)),
        idea: parsed.data.idea,
        candidates: parsed.data.candidates.map((c) => {
          const rate = candidateRate(c);
          return {
            model: c.model,
            billing: c.billing,
            tier: inferCandidateTier(c.model, c.notes, allIds),
            inputUsdPerMillion: rate?.input ?? null,
            outputUsdPerMillion: rate?.output ?? null,
            strengths: c.notes,
          };
        }),
        strict: parsed.data.strict,
        preserveValidLlmPick: true,
      });
      const plan = validatePlan(calibrated, parsed.data);
      return NextResponse.json(
        { plan },
        { headers: { "Cache-Control": "no-store" } },
      );
    } catch {
      return error(
        "The model returned an incomplete or inconsistent plan. Try a stronger planning model or narrower scope.",
        502,
      );
    }
  } catch {
    return error(
      "Could not reach the planner model or the request timed out.",
      502,
    );
  }
}

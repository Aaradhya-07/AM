import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getSelfHostedPlannerAccess } from "../lib/planner-access";
import { listSelfHostedModels } from "../lib/self-hosted-models";

const { readHeaders, getUser, createClient } = vi.hoisted(() => ({
  readHeaders: vi.fn(),
  getUser: vi.fn(),
  createClient: vi.fn(),
}));

vi.mock("next/headers", () => ({ headers: readHeaders }));
vi.mock("../lib/supabase/server", () => ({ createClient }));

const endpoint = "https://models.example.com/v1/chat/completions";

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("ANVILMARK_PLANNER_ENDPOINT", endpoint);
  vi.stubEnv("ANVILMARK_PLANNER_AUTH", "vercel-oidc");
  vi.stubEnv("ANVILMARK_PLANNER_ALLOWED_EMAILS", "");
  vi.stubEnv("ANVILMARK_PLANNER_MODELS_URL", "");
  readHeaders.mockResolvedValue(
    new Headers({ "x-vercel-oidc-token": "token" }),
  );
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("protected model gateway", () => {
  it("requires the deployment token without requiring a visitor account", async () => {
    expect(await getSelfHostedPlannerAccess()).toEqual({
      endpoint,
      token: "token",
    });

    readHeaders.mockResolvedValue(new Headers());
    expect(await getSelfHostedPlannerAccess()).toBeNull();
  });

  it("preserves local HTTP inference and disallows HTTP with Vercel authentication", async () => {
    const localEndpoint = "http://127.0.0.1:8080/v1/chat/completions";
    vi.stubEnv("ANVILMARK_PLANNER_ENDPOINT", localEndpoint);
    expect(await getSelfHostedPlannerAccess()).toBeNull();

    vi.stubEnv("ANVILMARK_PLANNER_AUTH", "");
    expect(await getSelfHostedPlannerAccess()).toEqual({
      endpoint: localEndpoint,
    });
    expect(readHeaders).not.toHaveBeenCalled();
  });

  it("only sends discovery credentials to the configured HTTPS origin", async () => {
    const fetchModels = vi
      .fn()
      .mockResolvedValue(Response.json({ data: [{ id: "test-model" }] }));
    vi.stubGlobal("fetch", fetchModels);
    expect(await listSelfHostedModels()).toEqual([]);
    vi.stubEnv(
      "ANVILMARK_PLANNER_MODELS_URL",
      "https://other.example.com/v1/models",
    );
    expect(await listSelfHostedModels("token")).toEqual([]);
    expect(fetchModels).not.toHaveBeenCalled();

    vi.stubEnv("ANVILMARK_PLANNER_MODELS_URL", "");
    expect(await listSelfHostedModels("token")).toMatchObject([
      { id: "test-model" },
    ]);
    expect(fetchModels).toHaveBeenCalledWith(
      "https://models.example.com/v1/models",
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: "Bearer token" }),
      }),
    );
  });

  it("allows only verified Supabase accounts on the self-hosted allowlist", async () => {
    const localEndpoint = "http://100.88.244.77:8080/v1/chat/completions";
    vi.stubEnv("ANVILMARK_PLANNER_ENDPOINT", localEndpoint);
    vi.stubEnv("ANVILMARK_PLANNER_AUTH", "supabase-allowlist");
    expect(await getSelfHostedPlannerAccess()).toBeNull();
    expect(createClient).not.toHaveBeenCalled();

    vi.stubEnv("ANVILMARK_PLANNER_ALLOWED_EMAILS", " owner@example.com ");
    createClient.mockResolvedValue({ auth: { getUser } });
    getUser.mockResolvedValue({ data: { user: null }, error: null });
    expect(await getSelfHostedPlannerAccess()).toBeNull();

    for (const user of [
      { email: "other@example.com", email_confirmed_at: "2026-12-04" },
      { email: "owner@example.com" },
    ]) {
      getUser.mockResolvedValue({ data: { user }, error: null });
      expect(await getSelfHostedPlannerAccess()).toBeNull();
    }

    const user = { email: "Owner@example.com", email_confirmed_at: "2026-12-04" };
    getUser.mockResolvedValue({ data: { user }, error: null });
    expect(await getSelfHostedPlannerAccess()).toEqual({ endpoint: localEndpoint });
  });

  it("allows all signed-in accounts while rejecting anonymous sessions", async () => {
    vi.stubEnv("ANVILMARK_PLANNER_AUTH", "supabase-authenticated");
    createClient.mockResolvedValue({ auth: { getUser } });

    getUser.mockResolvedValue({ data: { user: null }, error: null });
    expect(await getSelfHostedPlannerAccess()).toBeNull();

    getUser.mockResolvedValue({
      data: { user: { id: "anonymous", is_anonymous: true } },
      error: null,
    });
    expect(await getSelfHostedPlannerAccess()).toBeNull();

    getUser.mockResolvedValue({
      data: { user: { id: "visitor", email: "visitor@example.com" } },
      error: null,
    });
    expect(await getSelfHostedPlannerAccess()).toEqual({ endpoint });
  });
});

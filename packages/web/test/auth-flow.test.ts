import { afterEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({
  exchangeCodeForSession: vi.fn(),
  createClient: vi.fn(),
}));

vi.mock("../lib/supabase/server", () => ({ createClient: auth.createClient }));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe("Supabase configuration", () => {
  it("rejects missing, placeholder, and malformed settings", async () => {
    const { getSupabaseConfig } = await import("../lib/supabase/config");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", undefined);
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", undefined);
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", undefined);
    expect(getSupabaseConfig()).toBeNull();

    vi.stubEnv(
      "NEXT_PUBLIC_SUPABASE_URL",
      "https://your-project-ref.supabase.co",
    );
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "some-key");
    expect(getSupabaseConfig()).toBeNull();

    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "not-a-url");
    expect(getSupabaseConfig()).toBeNull();

    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "your-anon-key");
    expect(getSupabaseConfig()).toBeNull();
  });

  it("accepts valid Supabase endpoints and prefers the publishable key", async () => {
    const { getSupabaseConfig } = await import("../lib/supabase/config");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "test-publishable-key");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "test-anon-key");
    expect(getSupabaseConfig()).toEqual({
      url: "https://example.supabase.co",
      publicKey: "test-publishable-key",
    });

    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://localhost:54321");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", undefined);
    expect(getSupabaseConfig()).toEqual({
      url: "http://localhost:54321",
      publicKey: "test-anon-key",
    });
  });
});

describe("OAuth callback", () => {
  it("redirects on the public origin when the proxy supplies a loopback URL", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://public.example");
    const { GET } = await import("../app/auth/callback/route");
    auth.exchangeCodeForSession.mockResolvedValue({ error: null });
    auth.createClient.mockResolvedValue({
      auth: { exchangeCodeForSession: auth.exchangeCodeForSession },
    });

    const callback = new URL("https://localhost:3000/auth/callback");
    const missingCode = await GET(new Request(callback));
    expect(new URL(missingCode.headers.get("location")!).origin).toBe(
      "https://public.example",
    );

    callback.searchParams.set("code", "abc");
    const success = await GET(new Request(callback));
    expect(success.headers.get("location")).toBe(
      "https://public.example/workspace",
    );
  });

  it("returns provider errors to the sign-in page", async () => {
    const { GET } = await import("../app/auth/callback/route");
    const response = await GET(
      new Request(
        "https://example.com/auth/callback?error=access_denied&error_description=Try+again",
      ),
    );
    expect(response.headers.get("location")).toBe(
      "https://example.com/login?error=Try%20again",
    );
    expect(auth.createClient).not.toHaveBeenCalled();
  });

  it("exchanges the code once and redirects only within this site", async () => {
    const { GET } = await import("../app/auth/callback/route");
    auth.exchangeCodeForSession.mockResolvedValue({ error: null });
    auth.createClient.mockResolvedValue({
      auth: { exchangeCodeForSession: auth.exchangeCodeForSession },
    });

    const response = await GET(
      new Request("https://example.com/auth/callback?code=abc&next=%2Fbeta"),
    );
    expect(auth.exchangeCodeForSession).toHaveBeenCalledExactlyOnceWith("abc");
    expect(response.headers.get("location")).toBe("https://example.com/beta");
    expect(response.headers.get("cache-control")).toBe("private, no-store");

    const unsafe = await GET(
      new Request(
        "https://example.com/auth/callback?code=def&next=%2F%2Fevil.example",
      ),
    );
    expect(unsafe.headers.get("location")).toBe(
      "https://example.com/workspace",
    );
  });

  it("shows exchange failures on the sign-in page", async () => {
    const { GET } = await import("../app/auth/callback/route");
    auth.exchangeCodeForSession.mockResolvedValue({
      error: { message: "Code expired" },
    });
    auth.createClient.mockResolvedValue({
      auth: { exchangeCodeForSession: auth.exchangeCodeForSession },
    });
    const response = await GET(
      new Request("https://example.com/auth/callback?code=expired"),
    );
    expect(response.headers.get("location")).toBe(
      "https://example.com/login?error=Code%20expired",
    );
  });
});

import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { getSupabaseConfig } from "../../../../../lib/supabase/config";

export async function POST(request: Request) {
  const config = getSupabaseConfig();
  if (!config) {
    return NextResponse.json(
      { error: "Supabase authentication is not configured on this server." },
      { status: 503, headers: { "Cache-Control": "private, no-store" } },
    );
  }

  let refreshToken = "";
  try {
    const body = (await request.json()) as { refresh_token?: unknown };
    if (typeof body.refresh_token === "string") {
      refreshToken = body.refresh_token.trim();
    }
  } catch {
    return NextResponse.json(
      { error: "Expected JSON body with refresh_token." },
      { status: 400, headers: { "Cache-Control": "private, no-store" } },
    );
  }

  if (!refreshToken) {
    return NextResponse.json(
      { error: "Missing refresh_token." },
      { status: 400, headers: { "Cache-Control": "private, no-store" } },
    );
  }

  const supabase = createSupabaseClient(config.url, config.publicKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  const { data, error } = await supabase.auth.refreshSession({
    refresh_token: refreshToken,
  });

  if (error || !data.session) {
    return NextResponse.json(
      {
        error:
          "CLI session expired or was revoked. Run `anvilmark login` to re-authenticate.",
      },
      { status: 401, headers: { "Cache-Control": "private, no-store" } },
    );
  }

  return NextResponse.json(
    {
      access_token: data.session.access_token,
      refresh_token: data.session.refresh_token,
      expires_at: data.session.expires_at,
      email: data.user?.email ?? undefined,
      user_id: data.user?.id ?? undefined,
    },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}

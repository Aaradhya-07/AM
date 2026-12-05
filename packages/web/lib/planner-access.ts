import { headers } from "next/headers";
import { createClient } from "./supabase/server";

export async function getSelfHostedPlannerAccess(): Promise<{
  endpoint: string;
  token?: string;
} | null> {
  const endpoint = process.env.ANVILMARK_PLANNER_ENDPOINT?.trim();
  if (!endpoint) return null;
  const mode = process.env.ANVILMARK_PLANNER_AUTH?.trim();

  if (!mode) return { endpoint };

  if (mode === "vercel-oidc") {
    if (URL.parse(endpoint)?.protocol !== "https:") return null;
    const token = (await headers()).get("x-vercel-oidc-token");
    return token ? { endpoint, token } : null;
  }

  if (mode !== "supabase-allowlist") return null;
  const allowedEmails = (process.env.ANVILMARK_PLANNER_ALLOWED_EMAILS ?? "")
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
  if (allowedEmails.length === 0) return null;

  const supabase = await createClient();
  if (!supabase) return null;
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  const email = user?.email?.toLowerCase();
  if (
    error ||
    !user?.email_confirmed_at ||
    !email ||
    !allowedEmails.includes(email)
  ) {
    return null;
  }

  return { endpoint };
}

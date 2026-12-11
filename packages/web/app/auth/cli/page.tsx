import { redirect } from "next/navigation";

export default async function LegacyAuthCliRedirect({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const qs = new URLSearchParams();
  for (const [key, val] of Object.entries(params)) {
    if (typeof val === "string") qs.set(key, val);
  }
  const suffix = qs.toString();
  redirect(suffix ? `/cli-auth?${suffix}` : "/cli-auth");
}

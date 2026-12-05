export function getAuthRedirectOrigin(requestUrl: string): string {
  if (process.env.NODE_ENV !== "development") {
    const publicUrl = URL.parse(process.env.NEXT_PUBLIC_SITE_URL ?? "");
    if (publicUrl?.protocol === "https:" || publicUrl?.protocol === "http:") {
      return publicUrl.origin;
    }
  }
  return new URL(requestUrl).origin;
}

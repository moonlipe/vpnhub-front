export type AuthZone = "zone0" | "zone1" | "zone2";

export function classifyApiZone(pathname: string): AuthZone {
  if (pathname.startsWith("/api/v1/onboarding/")) {
    return "zone0";
  }
  if (pathname === "/api/v1/account" || pathname.startsWith("/api/v1/account/")) {
    return "zone1";
  }
  return "zone2";
}

export function problemJson(
  status: number,
  title: string,
  detail: string,
  extraHeaders?: Record<string, string>,
): Response {
  return new Response(
    JSON.stringify({
      title,
      status,
      detail,
    }),
    {
      status,
      headers: {
        "Content-Type": "application/problem+json",
        ...extraHeaders,
      },
    },
  );
}

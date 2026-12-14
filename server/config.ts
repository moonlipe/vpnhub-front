export interface BffConfig {
  port: number;
  apiUrl: string;
  cookieName: string;
  cookieSecure: boolean;
  sessionTtlSeconds: number;
  trustProxy: boolean;
  staticDir: string;
}

function parseBool(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined || value.trim() === "") return fallback;
  const v = value.trim().toLowerCase();
  if (v === "1" || v === "true" || v === "yes") return true;
  if (v === "0" || v === "false" || v === "no") return false;
  return fallback;
}

function parseIntOr(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  const n = Number.parseInt(value, 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): BffConfig {
  const rawApiUrl = (env.VPNHUB_API_URL ?? "http://127.0.0.1:8080").trim();
  const apiUrl = rawApiUrl.replace(/\/+$/, "");

  return {
    port: parseIntOr(env.BFF_PORT, 3000),
    apiUrl,
    cookieName: (env.BFF_COOKIE_NAME ?? "vpnhub_bff_session").trim() || "vpnhub_bff_session",
    cookieSecure: parseBool(env.BFF_COOKIE_SECURE, true),
    sessionTtlSeconds: parseIntOr(env.BFF_SESSION_TTL_SECONDS, 60 * 60 * 24 * 7),
    trustProxy: parseBool(env.BFF_TRUST_PROXY, true),
    staticDir: (env.BFF_STATIC_DIR ?? "dist").trim() || "dist",
  };
}

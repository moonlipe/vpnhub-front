import createClient, { type Middleware } from "openapi-fetch";
import type { components, operations, paths } from "./schema.js";

export type Engine = "forti" | "snx" | "wireguard" | "unknown";
export type Status = "active" | "degraded" | "connecting" | "offline" | "stopped" | "missing" | "unknown";
export type Bucket = "active" | "degraded" | "offline";
export type Severity = "info" | "warning" | "critical";
export type Perms = Schemas["Perms"];
export type Port = NonNullable<Schemas["VpnView"]["ports"]>[number];
export type Schemas = components["schemas"];
export type User = Schemas["User"];
export type APIKey = Schemas["APIKey"];
export type AccessStruct = Schemas["AccessStruct"];
export type WhoamiOut = Omit<Schemas["WhoamiOutBody"], "org" | "key"> & {
  org: { name?: string; subtitle?: string };
  key: APIKey | Record<string, unknown>;
};
export type OnboardingConfig = Schemas["OnboardingConfigOutBody"];
export type AccountMe = Schemas["AccountMeOutBody"];
export type VpnView = Omit<
  Schemas["VpnView"],
  "bucket" | "status" | "type" | "ports" | "interfaces" | "tunnel_addrs" | "routes"
> & {
  bucket: Bucket;
  status: Status;
  type: Engine;
  ports: Port[];
  interfaces: string[];
  tunnel_addrs: string[];
  routes: string[];
};
export type VPN = VpnView;
export type DashboardOut = Omit<Schemas["DashboardOutBody"], "series"> & {
  series: NonNullable<Schemas["DashboardOutBody"]["series"]>;
};
export type TrafficPoint = DashboardOut["series"][number];
export type VpnEvent = Schemas["Event"];
export type EventStats = Schemas["EventStats"];
export type Profile = Omit<Schemas["Profile"], "member_ids" | "vpn_ids"> & {
  member_ids: number[];
  vpn_ids: number[];
};
export type UserRef = User;
export type VPNRef = VPN;
export type Settings = Schemas["Settings"];
export type PendingRegistration = Schemas["PendingRegistration"];
export type TunnelPayload = Schemas["TunnelPayload"];
export type TunnelInput = TunnelPayload;
export type TunnelSpec = TunnelPayload["spec"];
export type TunnelConfigView = Schemas["TunnelConfigView"];
export type TunnelConfig = TunnelConfigView;
export type TunnelBundle = Schemas["TunnelBundle"];
export type ExportedTunnel = NonNullable<TunnelBundle["tunnels"]>[number];
export type Forward = Schemas["Forward"];
export type WGPeer = Schemas["WGPeer"];
export type BatchImportInput = Schemas["BatchImportInputBody"];
export type BatchImportOut = Schemas["BatchImportOutBody"];
export type VpnSecretsOut = Schemas["VpnSecretsOutBody"];
export type Secrets = VpnSecretsOut;
export type MfaItem = Schemas["MfaItem"];

export function logsURL(vpnId: number, source: string, tail = 200, follow = true): string {
  const qs = new URLSearchParams({
    source,
    tail: String(tail),
    follow: String(follow),
  });
  return `/api/v1/vpns/${vpnId}/logs?${qs.toString()}`;
}
export type PatchVpnBody = operations["patch-vpn"]["requestBody"]["content"]["application/json"];
export type ProfileInputBody = operations["post-profile"]["requestBody"]["content"]["application/json"];
export type PatchUserBody = operations["patch-user"]["requestBody"]["content"]["application/json"];

export type AuthZone = "zone1" | "zone2";

export interface BffSessionStatus {
  zone1: boolean;
  zone1_expires_at?: string;
  zone2: boolean;
  zone2_key_id?: string;
}

export interface CreateAndConnectKeyOut {
  key: APIKey;
  api_key: string;
  api_secret: string;
  whoami: WhoamiOut;
}

export interface ProblemDetail {
  title?: string;
  status?: number;
  detail?: string;
  errors?: { location?: string; message?: string; value?: unknown }[];
}

export class ApiError extends Error {
  status: number;
  problem?: ProblemDetail;

  constructor(status: number, message: string, problem?: ProblemDetail) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.problem = problem;
  }
}

export const sessionEvents = new EventTarget();

export function formatProblemDetail(problem: ProblemDetail | undefined, fallbackStatus?: number): string {
  if (!problem) {
    return fallbackStatus ? `Erro HTTP ${fallbackStatus}` : "Erro inesperado";
  }
  const base = problem.detail?.trim() || problem.title?.trim() || (fallbackStatus ? `Erro HTTP ${fallbackStatus}` : "Erro");
  if (Array.isArray(problem.errors) && problem.errors.length > 0) {
    const details = problem.errors
      .map((e) => {
        const loc = e.location ? `${e.location}: ` : "";
        return `${loc}${e.message ?? ""}`.trim();
      })
      .filter(Boolean);
    if (details.length > 0) {
      return `${base} (${details.join("; ")})`;
    }
  }
  return base;
}

export function errMsg(err: unknown): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof Error) return err.message;
  if (typeof err === "object" && err !== null) {
    return formatProblemDetail(err as ProblemDetail);
  }
  return String(err);
}

function inferZoneFromUrl(url: string): AuthZone {
  try {
    const pathname = new URL(url, "http://localhost").pathname;
    if (pathname.startsWith("/api/v1/account")) return "zone1";
  } catch {
    // ignore
  }
  return "zone2";
}

const authMiddleware: Middleware = {
  async onResponse({ request, response }) {
    if (response.status === 401) {
      const headerZone = response.headers.get("x-vpnhub-auth-zone");
      const zone: AuthZone =
        headerZone === "zone1" || headerZone === "zone2" ? headerZone : inferZoneFromUrl(request.url);
      sessionEvents.dispatchEvent(new CustomEvent("expired", { detail: { zone } }));
    }
    return response;
  },
};

export const rawApi = createClient<paths>({
  baseUrl: "",
  credentials: "same-origin",
});
rawApi.use(authMiddleware);

export async function unwrap<T>(
  promise: Promise<{ data?: T; error?: unknown; response: Response }>,
): Promise<T> {
  const { data, error, response } = await promise;
  if (error !== undefined || !response.ok) {
    const problem = (typeof error === "object" && error !== null ? error : undefined) as ProblemDetail | undefined;
    throw new ApiError(response.status, formatProblemDetail(problem, response.status), problem);
  }
  return data as T;
}

async function bffRequest<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: "same-origin",
    ...init,
    headers: {
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      Accept: "application/json",
      ...init?.headers,
    },
  });

  if (res.status === 204) {
    return undefined as T;
  }

  const text = await res.text();
  let parsed: unknown;
  try {
    parsed = text ? JSON.parse(text) : undefined;
  } catch {
    parsed = undefined;
  }

  if (!res.ok) {
    const problem = (typeof parsed === "object" && parsed !== null ? parsed : undefined) as ProblemDetail | undefined;
    if (res.status === 401) {
      const hz = res.headers.get("x-vpnhub-auth-zone");
      if (hz === "zone1" || hz === "zone2") {
        sessionEvents.dispatchEvent(new CustomEvent("expired", { detail: { zone: hz } }));
      }
    }
    throw new ApiError(res.status, formatProblemDetail(problem, res.status), problem);
  }

  return parsed as T;
}

export const bff = {
  session: () => bffRequest<BffSessionStatus>("/bff/session"),
  login: (login: string, password: string) =>
    bffRequest<{ user: User; expires_at: string; bootstrap_warning: boolean }>("/bff/auth/login", {
      method: "POST",
      body: JSON.stringify({ login, password }),
    }),
  connectKey: (api_key: string, api_secret: string) =>
    bffRequest<WhoamiOut>("/bff/auth/connect-key", {
      method: "POST",
      body: JSON.stringify({ api_key, api_secret }),
    }),
  createAndConnectKey: (name: string, expires_at?: string) =>
    bffRequest<CreateAndConnectKeyOut>("/bff/auth/create-and-connect-key", {
      method: "POST",
      body: JSON.stringify(expires_at ? { name, expires_at } : { name }),
    }),
  disconnectKey: () =>
    bffRequest<void>("/bff/auth/disconnect-key", {
      method: "POST",
    }),
  logout: () =>
    bffRequest<void>("/bff/auth/logout", {
      method: "POST",
    }),
};

function normalizeVpn(v: Schemas["VpnView"]): VPN {
  return {
    ...v,
    bucket: v.bucket as Bucket,
    status: v.status as Status,
    type: v.type as Engine,
    ports: v.ports ?? [],
    interfaces: v.interfaces ?? [],
    tunnel_addrs: v.tunnel_addrs ?? [],
    routes: v.routes ?? [],
  };
}

function normalizeProfile(p: Schemas["Profile"]): Profile {
  return {
    ...p,
    member_ids: p.member_ids ?? [],
    vpn_ids: p.vpn_ids ?? [],
  };
}

export const api = {
  // Zone 0: Public Onboarding
  onboardingConfig: () => unwrap(rawApi.GET("/api/v1/onboarding/config")),
  signup: (body: Schemas["SignupInputBody"]) =>
    unwrap(rawApi.POST("/api/v1/onboarding/signup", { body })),
  verify: (body: Schemas["VerifyInputBody"]) =>
    unwrap(rawApi.POST("/api/v1/onboarding/verify", { body })),
  resendVerification: (email: string) =>
    unwrap(rawApi.POST("/api/v1/onboarding/resend", { body: { email } })),

  // Zone 1: Account
  accountMe: () => unwrap(rawApi.GET("/api/v1/account/me")),
  updateAccountMe: (display_name: string, email: string) =>
    unwrap(rawApi.PATCH("/api/v1/account/me", { body: { display_name, email } })),
  changePassword: (current_password: string, new_password: string) =>
    unwrap(rawApi.POST("/api/v1/account/password", { body: { current_password, new_password } })),
  listKeys: () => unwrap(rawApi.GET("/api/v1/account/keys")),
  createKey: (name: string, expires_at?: string) =>
    unwrap(rawApi.POST("/api/v1/account/keys", { body: expires_at ? { name, expires_at } : { name } })),
  revokeKey: (id: number) =>
    unwrap(rawApi.DELETE("/api/v1/account/keys/{id}", { params: { path: { id } } })),

  // Zone 2: Operational
  whoami: async () => (await unwrap(rawApi.GET("/api/v1/whoami"))) as unknown as WhoamiOut,
  dashboard: async (period: "1h" | "24h" | "7d" = "1h"): Promise<DashboardOut> => {
    const r = await unwrap(rawApi.GET("/api/v1/dashboard", { params: { query: { period } } }));
    return { ...r, series: r.series ?? [] };
  },
  mfa: () => unwrap(rawApi.GET("/api/v1/mfa")),
  syncInventory: () => unwrap(rawApi.POST("/api/v1/inventory/sync")),

  vpns: async () => {
    const r = await unwrap(rawApi.GET("/api/v1/vpns"));
    return { ...r, vpns: (r.vpns ?? []).map(normalizeVpn) };
  },
  vpn: async (id: number) => normalizeVpn(await unwrap(rawApi.GET("/api/v1/vpns/{id}", { params: { path: { id } } }))),
  vpnAction: (id: number, action: "start" | "stop" | "restart") =>
    unwrap(rawApi.POST("/api/v1/vpns/{id}/{action}", { params: { path: { id, action } } })),
  updateVpn: (id: number, body: PatchVpnBody) =>
    unwrap(rawApi.PATCH("/api/v1/vpns/{id}", { params: { path: { id } }, body })),
  updateVPN: (id: number, body: PatchVpnBody) =>
    unwrap(rawApi.PATCH("/api/v1/vpns/{id}", { params: { path: { id } }, body })),
  deleteVpn: (id: number) => unwrap(rawApi.DELETE("/api/v1/vpns/{id}", { params: { path: { id } } })),
  vpnSecrets: (id: number) => unwrap(rawApi.GET("/api/v1/vpns/{id}/secrets", { params: { path: { id } } })),
  secrets: (id: number) => unwrap(rawApi.GET("/api/v1/vpns/{id}/secrets", { params: { path: { id } } })),
  vpnLogSources: (id: number) =>
    unwrap(rawApi.GET("/api/v1/vpns/{id}/logs/sources", { params: { path: { id } } })),
  logSources: (id: number) =>
    unwrap(rawApi.GET("/api/v1/vpns/{id}/logs/sources", { params: { path: { id } } })),

  // Tunnels (Superadmin)
  tunnelDefaults: () => unwrap(rawApi.GET("/api/v1/tunnels/defaults")),
  getTunnel: (id: number) => unwrap(rawApi.GET("/api/v1/tunnels/{id}", { params: { path: { id } } })),
  tunnel: (id: number) => unwrap(rawApi.GET("/api/v1/tunnels/{id}", { params: { path: { id } } })),
  createTunnel: (body: TunnelPayload) => unwrap(rawApi.POST("/api/v1/tunnels", { body })),
  updateTunnel: (id: number, body: TunnelPayload) =>
    unwrap(rawApi.PUT("/api/v1/tunnels/{id}", { params: { path: { id } }, body })),
  deleteTunnel: (id: number) => unwrap(rawApi.DELETE("/api/v1/tunnels/{id}", { params: { path: { id } } })),
  exportTunnels: () => unwrap(rawApi.GET("/api/v1/tunnels/export")),
  exportTunnel: (id: number) => unwrap(rawApi.GET("/api/v1/tunnels/{id}/export", { params: { path: { id } } })),
  importTunnel: (id: number) =>
    unwrap(rawApi.POST("/api/v1/tunnels/{id}/import", { params: { path: { id } } })),
  importTunnelsBatch: (body: BatchImportInput) =>
    unwrap(rawApi.POST("/api/v1/tunnels/import", { body })),

  // Events
  events: (query?: paths["/api/v1/events"]["get"]["parameters"]["query"]) =>
    unwrap(rawApi.GET("/api/v1/events", { params: { query } })),

  // Profiles
  profiles: async () => {
    const r = await unwrap(rawApi.GET("/api/v1/profiles"));
    return { ...r, profiles: (r.profiles ?? []).map(normalizeProfile) };
  },
  createProfile: (body: ProfileInputBody) => unwrap(rawApi.POST("/api/v1/profiles", { body })),
  updateProfile: (id: number, body: ProfileInputBody) =>
    unwrap(rawApi.PUT("/api/v1/profiles/{id}", { params: { path: { id } }, body })),
  saveProfile: (id: number | undefined, body: ProfileInputBody) =>
    id ? unwrap(rawApi.PUT("/api/v1/profiles/{id}", { params: { path: { id } }, body })) : unwrap(rawApi.POST("/api/v1/profiles", { body })),
  deleteProfile: (id: number) => unwrap(rawApi.DELETE("/api/v1/profiles/{id}", { params: { path: { id } } })),

  // Users & Invitations
  users: () => unwrap(rawApi.GET("/api/v1/users")),
  inviteUser: (body: Schemas["InviteUserInputBody"]) => unwrap(rawApi.POST("/api/v1/users/invite", { body })),
  invitations: () => unwrap(rawApi.GET("/api/v1/users/invitations")),
  cancelInvitation: (id: number) =>
    unwrap(rawApi.DELETE("/api/v1/users/invitations/{id}", { params: { path: { id } } })),
  updateUser: (id: number, body: PatchUserBody) =>
    unwrap(rawApi.PATCH("/api/v1/users/{id}", { params: { path: { id } }, body })),
  deleteUser: (id: number) => unwrap(rawApi.DELETE("/api/v1/users/{id}", { params: { path: { id } } })),
  revokeUserKeys: (id: number) =>
    unwrap(rawApi.POST("/api/v1/users/{id}/keys/revoke", { params: { path: { id } } })),

  // Settings & Sessions
  settings: () => unwrap(rawApi.GET("/api/v1/settings")),
  updateSettings: (body: Settings) => unwrap(rawApi.PUT("/api/v1/settings", { body })),
  testWebhook: (url: string) => unwrap(rawApi.POST("/api/v1/settings/webhook-test", { body: { url } })),
  testSmtp: (to: string) => unwrap(rawApi.POST("/api/v1/settings/smtp-test", { body: { to } })),
  revokeAllSessions: () => unwrap(rawApi.POST("/api/v1/sessions/revoke-all")),
};

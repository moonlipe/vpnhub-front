import { Hono } from "hono";
import { getCookie } from "hono/cookie";
import type { BffConfig } from "../config.js";
import {
  clearSessionCookie,
  getSessionFromContext,
  SessionStore,
  setSessionCookie,
  toPublicStatus,
} from "../session.js";
import { problemJson } from "../zones.js";

export interface AuthRouteDeps {
  config: BffConfig;
  store: SessionStore;
  fetchFn?: typeof fetch;
}

function forwardErrorResponse(res: Response, bodyText: string): Response {
  const ct = res.headers.get("content-type") ?? "application/problem+json";
  return new Response(bodyText, {
    status: res.status,
    headers: { "Content-Type": ct },
  });
}

export function createAuthRoutes({ config, store, fetchFn = fetch }: AuthRouteDeps): Hono {
  const app = new Hono();

  app.get("/session", (c) => {
    const session = getSessionFromContext(c, store, config);
    return c.json(toPublicStatus(session));
  });

  app.post("/auth/login", async (c) => {
    const payload = await c.req.text();
    let upstream: Response;
    try {
      upstream = await fetchFn(`${config.apiUrl}/api/v1/account/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: payload,
      });
    } catch {
      return problemJson(502, "Bad Gateway", "Unable to reach vpnhub-api");
    }

    const bodyText = await upstream.text();
    if (!upstream.ok) {
      return forwardErrorResponse(upstream, bodyText);
    }

    let data: {
      token?: string;
      expires_at?: string;
      user?: unknown;
      bootstrap_warning?: boolean;
    };
    try {
      data = JSON.parse(bodyText);
    } catch {
      return problemJson(502, "Bad Gateway", "Invalid JSON from vpnhub-api");
    }

    if (!data.token) {
      return problemJson(502, "Bad Gateway", "Missing token in upstream login response");
    }

    const oldId = getCookie(c, config.cookieName);
    const session = store.rotate(oldId, {
      z1: { token: data.token, expiresAt: data.expires_at },
    });
    setSessionCookie(c, config, session.id);

    return c.json({
      user: data.user,
      expires_at: data.expires_at,
      bootstrap_warning: Boolean(data.bootstrap_warning),
    });
  });

  app.post("/auth/connect-key", async (c) => {
    let body: { api_key?: string; api_secret?: string };
    try {
      body = await c.req.json();
    } catch {
      return problemJson(400, "Bad Request", "Invalid JSON body");
    }

    const keyId = body.api_key?.trim() ?? "";
    const keySecret = body.api_secret?.trim() ?? "";
    if (!keyId || !keySecret) {
      return problemJson(400, "Bad Request", "api_key and api_secret are required");
    }

    let upstream: Response;
    try {
      upstream = await fetchFn(`${config.apiUrl}/api/v1/whoami`, {
        method: "GET",
        headers: {
          "X-API-Key": keyId,
          "X-API-Secret": keySecret,
          Accept: "application/json",
        },
      });
    } catch {
      return problemJson(502, "Bad Gateway", "Unable to reach vpnhub-api");
    }

    const bodyText = await upstream.text();
    if (!upstream.ok) {
      return forwardErrorResponse(upstream, bodyText);
    }

    const existing = getSessionFromContext(c, store, config);
    const z2 = { keyId, keySecret };
    if (existing) {
      existing.z2 = z2;
      setSessionCookie(c, config, existing.id);
    } else {
      const created = store.create({ z2 });
      setSessionCookie(c, config, created.id);
    }

    return new Response(bodyText, {
      status: 200,
      headers: { "Content-Type": upstream.headers.get("content-type") ?? "application/json" },
    });
  });

  app.post("/auth/create-and-connect-key", async (c) => {
    const session = getSessionFromContext(c, store, config);
    if (!session?.z1?.token) {
      return problemJson(401, "Unauthorized", "Zone 1 account session required", {
        "X-VPNHUB-Auth-Zone": "zone1",
      });
    }

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Accept: "application/json",
      Authorization: `Bearer ${session.z1.token}`,
    };
    if (session.z2?.keyId && session.z2?.keySecret) {
      headers["X-API-Key"] = session.z2.keyId;
      headers["X-API-Secret"] = session.z2.keySecret;
    }

    const bodyText = await c.req.text();
    let createRes: Response;
    try {
      createRes = await fetchFn(`${config.apiUrl}/api/v1/account/keys`, {
        method: "POST",
        headers,
        body: bodyText,
      });
    } catch {
      return problemJson(502, "Bad Gateway", "Unable to reach vpnhub-api");
    }

    const createText = await createRes.text();
    if (createRes.status === 401) {
      session.z1 = undefined;
      if (!session.z2) {
        store.delete(session.id);
        clearSessionCookie(c, config);
      }
      return forwardErrorResponse(createRes, createText);
    }
    if (!createRes.ok) {
      return forwardErrorResponse(createRes, createText);
    }

    let created: { key?: unknown; api_key?: string; api_secret?: string };
    try {
      created = JSON.parse(createText);
    } catch {
      return problemJson(502, "Bad Gateway", "Invalid JSON from vpnhub-api");
    }

    if (!created.api_key || !created.api_secret) {
      return problemJson(502, "Bad Gateway", "Missing api_key or api_secret in upstream response");
    }

    let whoamiRes: Response;
    try {
      whoamiRes = await fetchFn(`${config.apiUrl}/api/v1/whoami`, {
        method: "GET",
        headers: {
          "X-API-Key": created.api_key,
          "X-API-Secret": created.api_secret,
          Accept: "application/json",
        },
      });
    } catch {
      return problemJson(502, "Bad Gateway", "Unable to validate created API key");
    }

    const whoamiText = await whoamiRes.text();
    if (!whoamiRes.ok) {
      return forwardErrorResponse(whoamiRes, whoamiText);
    }

    session.z2 = { keyId: created.api_key, keySecret: created.api_secret };
    setSessionCookie(c, config, session.id);

    return c.json({
      key: created.key,
      api_key: created.api_key,
      api_secret: created.api_secret,
      whoami: JSON.parse(whoamiText),
    });
  });

  app.post("/auth/disconnect-key", (c) => {
    const session = getSessionFromContext(c, store, config);
    if (session) {
      session.z2 = undefined;
      if (!session.z1) {
        store.delete(session.id);
        clearSessionCookie(c, config);
      }
    }
    return c.body(null, 204);
  });

  app.post("/auth/logout", async (c) => {
    const session = getSessionFromContext(c, store, config);
    const token = session?.z1?.token;
    if (session) {
      store.delete(session.id);
    }
    clearSessionCookie(c, config);

    if (token) {
      await fetchFn(`${config.apiUrl}/api/v1/account/logout`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => {});
    }

    return c.body(null, 204);
  });

  return app;
}

import { Hono } from "hono";
import type { BffConfig } from "../config.js";
import { clearSessionCookie, getSessionFromContext, SessionStore } from "../session.js";
import { classifyApiZone, problemJson } from "../zones.js";

export interface ProxyRouteDeps {
  config: BffConfig;
  store: SessionStore;
  fetchFn?: typeof fetch;
}

const HOP_BY_HOP_HEADERS = new Set([
  "connection",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
  "host",
  "cookie",
  "content-length",
]);

export function createProxyRoutes({ config, store, fetchFn = fetch }: ProxyRouteDeps): Hono {
  const app = new Hono();

  app.all("/*", async (c) => {
    const url = new URL(c.req.url);
    const zone = classifyApiZone(url.pathname);
    const session = getSessionFromContext(c, store, config);

    const headers = new Headers();
    for (const [key, value] of c.req.raw.headers.entries()) {
      const lower = key.toLowerCase();
      if (HOP_BY_HOP_HEADERS.has(lower)) continue;
      if (lower === "authorization" || lower === "x-api-key" || lower === "x-api-secret") continue;
      headers.set(key, value);
    }

    if (zone === "zone1") {
      if (!session?.z1?.token) {
        return problemJson(401, "Unauthorized", "Zone 1 account session required", {
          "X-VPNHUB-Auth-Zone": "zone1",
        });
      }
      headers.set("Authorization", `Bearer ${session.z1.token}`);
      if (session.z2?.keyId && session.z2?.keySecret) {
        headers.set("X-API-Key", session.z2.keyId);
        headers.set("X-API-Secret", session.z2.keySecret);
      }
    } else if (zone === "zone2") {
      if (!session?.z2?.keyId || !session?.z2?.keySecret) {
        return problemJson(401, "Unauthorized", "Zone 2 operational API key required", {
          "X-VPNHUB-Auth-Zone": "zone2",
        });
      }
      headers.set("X-API-Key", session.z2.keyId);
      headers.set("X-API-Secret", session.z2.keySecret);
    }

    const method = c.req.method.toUpperCase();
    const hasBody = method !== "GET" && method !== "HEAD";
    const body = hasBody ? await c.req.arrayBuffer() : undefined;

    let upstream: Response;
    try {
      upstream = await fetchFn(`${config.apiUrl}${url.pathname}${url.search}`, {
        method,
        headers,
        body: body && body.byteLength > 0 ? body : undefined,
      });
    } catch {
      return problemJson(502, "Bad Gateway", "Unable to reach vpnhub-api");
    }

    if (upstream.status === 401 && session && zone !== "zone0") {
      if (zone === "zone1") session.z1 = undefined;
      if (zone === "zone2") session.z2 = undefined;
      if (!session.z1 && !session.z2) {
        store.delete(session.id);
        clearSessionCookie(c, config);
      }
    }

    const resHeaders = new Headers();
    for (const [key, value] of upstream.headers.entries()) {
      if (HOP_BY_HOP_HEADERS.has(key.toLowerCase())) continue;
      if (key.toLowerCase() === "set-cookie") continue;
      resHeaders.set(key, value);
    }
    if (upstream.status === 401 && zone !== "zone0") {
      resHeaders.set("X-VPNHUB-Auth-Zone", zone);
    }

    return new Response(upstream.body, {
      status: upstream.status,
      headers: resHeaders,
    });
  });

  return app;
}

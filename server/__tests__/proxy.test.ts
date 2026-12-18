import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import { loadConfig } from "../config.js";
import { SessionStore } from "../session.js";

function extractCookiePair(setCookie: string | null): string {
  if (!setCookie) return "";
  return setCookie.split(";")[0] ?? "";
}

describe("BFF Auth, Zone Proxy & SPA Fallback", () => {
  const stores: SessionStore[] = [];
  const tempDirs: string[] = [];

  afterEach(() => {
    while (stores.length > 0) stores.pop()?.close();
    while (tempDirs.length > 0) rmSync(tempDirs.pop()!, { recursive: true, force: true });
  });

  function makeTestApp(fetchFn: typeof fetch, withStatic = false) {
    const store = new SessionStore(300, 0);
    stores.push(store);
    let staticDir = "dist";
    if (withStatic) {
      staticDir = mkdtempSync(path.join(os.tmpdir(), "vpnhub-front-test-"));
      tempDirs.push(staticDir);
      writeFileSync(path.join(staticDir, "index.html"), "<html><body>SPA_ROOT</body></html>");
    }
    const config = loadConfig({
      VPNHUB_API_URL: "http://upstream.test",
      BFF_COOKIE_SECURE: "false",
      BFF_STATIC_DIR: staticDir,
    });
    return { app: createApp({ config, store, fetchFn }), store };
  }

  it("proxies Zone 0 onboarding routes without credentials", async () => {
    const seen: { url: string; auth: string | null }[] = [];
    const { app } = makeTestApp(async (input, init) => {
      const headers = new Headers(init?.headers);
      seen.push({ url: String(input), auth: headers.get("authorization") });
      return new Response(JSON.stringify({ self_signup_enabled: true, org_name: "Org", org_subtitle: "", bootstrap_warning: false }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    const res = await app.request("/api/v1/onboarding/config");
    expect(res.status).toBe(200);
    expect(seen).toEqual([{ url: "http://upstream.test/api/v1/onboarding/config", auth: null }]);
  });

  it("handles Zone 1 login, hides raw token, and injects Bearer on /api/v1/account/me", async () => {
    const upstreamHeaders: Headers[] = [];
    const { app } = makeTestApp(async (input, init) => {
      const url = String(input);
      if (url.endsWith("/api/v1/account/login")) {
        return new Response(
          JSON.stringify({
            token: "secret-bearer-token",
            expires_at: "2026-12-31T00:00:00Z",
            bootstrap_warning: false,
            user: { id: 1, username: "alice" },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.endsWith("/api/v1/account/me")) {
        upstreamHeaders.push(new Headers(init?.headers));
        return new Response(JSON.stringify({ user: { id: 1, username: "alice" }, bootstrap_warning: false }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response("not found", { status: 404 });
    });

    const loginRes = await app.request("/bff/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ login: "alice", password: "password123" }),
    });
    expect(loginRes.status).toBe(200);
    const loginBody = await loginRes.text();
    expect(loginBody).not.toContain("secret-bearer-token");

    const cookie = extractCookiePair(loginRes.headers.get("set-cookie"));
    expect(cookie).toContain("vpnhub_bff_session=");

    const statusRes = await app.request("/bff/session", { headers: { Cookie: cookie } });
    expect(await statusRes.json()).toEqual({
      zone1: true,
      zone1_expires_at: "2026-12-31T00:00:00Z",
      zone2: false,
    });

    const meRes = await app.request("/api/v1/account/me", { headers: { Cookie: cookie } });
    expect(meRes.status).toBe(200);
    expect(upstreamHeaders[0]?.get("authorization")).toBe("Bearer secret-bearer-token");
  });

  it("supports create-and-connect-key, Zone 2 header injection, disconnect-key, and full logout", async () => {
    const calls: string[] = [];
    const { app, store } = makeTestApp(async (input, init) => {
      const url = String(input);
      const h = new Headers(init?.headers);
      calls.push(`${init?.method ?? "GET"} ${url}`);

      if (url.endsWith("/api/v1/account/login")) {
        return new Response(
          JSON.stringify({ token: "z1-tok", expires_at: "2026-12-31T00:00:00Z", bootstrap_warning: false, user: { id: 1 } }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.endsWith("/api/v1/account/keys")) {
        expect(h.get("authorization")).toBe("Bearer z1-tok");
        return new Response(
          JSON.stringify({ key: { id: 9, key_id: "k_abc" }, api_key: "k_abc", api_secret: "s_xyz" }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.endsWith("/api/v1/whoami")) {
        expect(h.get("x-api-key")).toBe("k_abc");
        expect(h.get("x-api-secret")).toBe("s_xyz");
        return new Response(JSON.stringify({ user: { id: 1 }, access: { admin: true }, bootstrap_warning: false }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.endsWith("/api/v1/vpns")) {
        expect(h.get("x-api-key")).toBe("k_abc");
        expect(h.get("x-api-secret")).toBe("s_xyz");
        expect(h.get("authorization")).toBeNull();
        return new Response(JSON.stringify({ vpns: [] }), { status: 200, headers: { "Content-Type": "application/json" } });
      }
      if (url.endsWith("/api/v1/account/logout")) {
        expect(h.get("authorization")).toBe("Bearer z1-tok");
        return new Response(null, { status: 204 });
      }
      return new Response("not found", { status: 404 });
    });

    const loginRes = await app.request("/bff/auth/login", {
      method: "POST",
      body: JSON.stringify({ login: "admin", password: "pw" }),
    });
    const cookie = extractCookiePair(loginRes.headers.get("set-cookie"));

    const ccRes = await app.request("/bff/auth/create-and-connect-key", {
      method: "POST",
      headers: { Cookie: cookie, "Content-Type": "application/json" },
      body: JSON.stringify({ name: "panel" }),
    });
    expect(ccRes.status).toBe(200);
    const ccJson = await ccRes.json();
    expect(ccJson.api_key).toBe("k_abc");
    expect(ccJson.api_secret).toBe("s_xyz");

    const vpnsRes = await app.request("/api/v1/vpns", { headers: { Cookie: cookie } });
    expect(vpnsRes.status).toBe(200);

    // Disconnect Zone 2 keeps Zone 1
    const discRes = await app.request("/bff/auth/disconnect-key", {
      method: "POST",
      headers: { Cookie: cookie },
    });
    expect(discRes.status).toBe(204);

    const vpnsAfterDisc = await app.request("/api/v1/vpns", { headers: { Cookie: cookie } });
    expect(vpnsAfterDisc.status).toBe(401);
    expect(vpnsAfterDisc.headers.get("x-vpnhub-auth-zone")).toBe("zone2");

    const statusAfterDisc = await app.request("/bff/session", { headers: { Cookie: cookie } });
    expect(await statusAfterDisc.json()).toMatchObject({ zone1: true, zone2: false });

    // Full logout clears Zone 1 and destroys session
    const logoutRes = await app.request("/bff/auth/logout", {
      method: "POST",
      headers: { Cookie: cookie },
    });
    expect(logoutRes.status).toBe(204);
    expect(store.size).toBe(0);
    expect(calls).toContain("POST http://upstream.test/api/v1/account/logout");
  });

  it("clears only the rejected zone on upstream 401", async () => {
    const { app, store } = makeTestApp(async (input) => {
      if (String(input).endsWith("/api/v1/vpns")) {
        return new Response(JSON.stringify({ title: "Unauthorized", status: 401, detail: "revoked" }), {
          status: 401,
          headers: { "Content-Type": "application/problem+json" },
        });
      }
      return new Response("ok", { status: 200 });
    });

    const session = store.create({
      z1: { token: "still-valid-z1" },
      z2: { keyId: "revoked-key", keySecret: "revoked-sec" },
    });
    const cookie = `vpnhub_bff_session=${session.id}`;

    const res = await app.request("/api/v1/vpns", { headers: { Cookie: cookie } });
    expect(res.status).toBe(401);
    expect(res.headers.get("x-vpnhub-auth-zone")).toBe("zone2");

    const statusRes = await app.request("/bff/session", { headers: { Cookie: cookie } });
    expect(await statusRes.json()).toEqual({ zone1: true, zone2: false });
  });

  it("serves SPA index.html for /verify?token=... and JSON 404 for unknown /api routes", async () => {
    const { app } = makeTestApp(async () => new Response("ok", { status: 200 }), true);

    const verifyRes = await app.request("/verify?token=abc12345");
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.headers.get("content-type")).toContain("text/html");
    expect(await verifyRes.text()).toContain("SPA_ROOT");

    const apiMissing = await app.request("/api/unknown");
    expect(apiMissing.status).toBe(404);
    expect(apiMissing.headers.get("content-type")).toContain("application/problem+json");
  });

  it("forwards Zone 2 step-up headers on Zone 1 routes only when Zone 2 is paired", async () => {
    const seen: { auth: string | null; key: string | null; sec: string | null }[] = [];
    const { app, store } = makeTestApp(async (_input, init) => {
      const h = new Headers(init?.headers);
      seen.push({ auth: h.get("authorization"), key: h.get("x-api-key"), sec: h.get("x-api-secret") });
      return new Response(JSON.stringify({ ok: true }), { status: 201, headers: { "Content-Type": "application/json" } });
    });

    const z1Only = store.create({ z1: { token: "tok-1" } });
    await app.request("/api/v1/account/keys", {
      method: "POST",
      headers: { Cookie: `vpnhub_bff_session=${z1Only.id}`, "Content-Type": "application/json" },
      body: JSON.stringify({ name: "first" }),
    });

    const z1AndZ2 = store.create({ z1: { token: "tok-2" }, z2: { keyId: "vhk_1", keySecret: "vhs_1" } });
    await app.request("/api/v1/account/keys", {
      method: "POST",
      headers: { Cookie: `vpnhub_bff_session=${z1AndZ2.id}`, "Content-Type": "application/json" },
      body: JSON.stringify({ name: "second" }),
    });

    expect(seen).toEqual([
      { auth: "Bearer tok-1", key: null, sec: null },
      { auth: "Bearer tok-2", key: "vhk_1", sec: "vhs_1" },
    ]);
  });
});

import { afterEach, describe, expect, it } from "vitest";
import { Hono } from "hono";
import { loadConfig } from "../config.js";
import { clearSessionCookie, SessionStore, setSessionCookie, toPublicStatus } from "../session.js";

describe("SessionStore & HttpOnly cookies", () => {
  const stores: SessionStore[] = [];
  afterEach(() => {
    while (stores.length > 0) stores.pop()?.close();
  });

  it("creates, retrieves, and expires sessions by TTL", () => {
    const store = new SessionStore(60, 0);
    stores.push(store);

    const t0 = 1_000_000;
    const s = store.create({ z1: { token: "tok-1", expiresAt: "2026-12-31T00:00:00Z" } }, t0);
    expect(s.id.length).toBeGreaterThanOrEqual(40);
    expect(store.get(s.id, t0 + 30_000)?.z1?.token).toBe("tok-1");
    // Sliding TTL extended from t0 + 30_000 to t0 + 90_000
    expect(store.get(s.id, t0 + 89_000)?.z1?.token).toBe("tok-1");
    // Expired past t0 + 89_000 + 60_000
    expect(store.get(s.id, t0 + 150_000)).toBeUndefined();
    expect(store.size).toBe(0);
  });

  it("rotates session ID and removes prior session", () => {
    const store = new SessionStore(60, 0);
    stores.push(store);

    const s1 = store.create({ z1: { token: "old" } });
    const s2 = store.rotate(s1.id, { z1: { token: "new" } });
    expect(s2.id).not.toBe(s1.id);
    expect(store.get(s1.id)).toBeUndefined();
    expect(store.get(s2.id)?.z1?.token).toBe("new");
  });

  it("prunes expired entries during sweep", () => {
    const store = new SessionStore(10, 0);
    stores.push(store);

    store.create({ z1: { token: "a" } }, 1000);
    store.create({ z1: { token: "b" } }, 20_000);
    const pruned = store.pruneExpired(15_000);
    expect(pruned).toBe(1);
    expect(store.size).toBe(1);
  });

  it("never exposes raw token or api_secret in public status", () => {
    const store = new SessionStore(60, 0);
    stores.push(store);
    const s = store.create({
      z1: { token: "super-secret-bearer", expiresAt: "2026-12-31T00:00:00Z" },
      z2: { keyId: "key_123", keySecret: "sec_456" },
    });
    const status = toPublicStatus(s);
    const serialized = JSON.stringify(status);
    expect(status).toEqual({
      zone1: true,
      zone1_expires_at: "2026-12-31T00:00:00Z",
      zone2: true,
      zone2_key_id: "key_123",
    });
    expect(serialized).not.toContain("super-secret-bearer");
    expect(serialized).not.toContain("sec_456");
  });

  it("sets HttpOnly, SameSite=Lax, and configurable Secure cookie flags", async () => {
    const prodCfg = loadConfig({ BFF_COOKIE_SECURE: "true" });
    const devCfg = loadConfig({ BFF_COOKIE_SECURE: "false" });

    const app = new Hono();
    app.get("/set-prod", (c) => {
      setSessionCookie(c, prodCfg, "sid-prod");
      return c.text("ok");
    });
    app.get("/set-dev", (c) => {
      setSessionCookie(c, devCfg, "sid-dev");
      return c.text("ok");
    });
    app.get("/clear", (c) => {
      clearSessionCookie(c, prodCfg);
      return c.text("ok");
    });

    const resProd = await app.request("/set-prod");
    const cookieProd = resProd.headers.get("set-cookie") ?? "";
    expect(cookieProd).toContain("vpnhub_bff_session=sid-prod");
    expect(cookieProd).toContain("HttpOnly");
    expect(cookieProd).toContain("SameSite=Lax");
    expect(cookieProd).toContain("Secure");

    const resDev = await app.request("/set-dev");
    const cookieDev = resDev.headers.get("set-cookie") ?? "";
    expect(cookieDev).toContain("HttpOnly");
    expect(cookieDev).toContain("SameSite=Lax");
    expect(cookieDev).not.toContain("Secure");

    const resClear = await app.request("/clear");
    const cookieClear = resClear.headers.get("set-cookie") ?? "";
    expect(cookieClear).toContain("Max-Age=0");
  });
});

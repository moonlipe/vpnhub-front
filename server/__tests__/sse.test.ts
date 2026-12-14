import { afterEach, describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import { loadConfig } from "../config.js";
import { SessionStore } from "../session.js";

describe("BFF SSE log streaming proxy", () => {
  const stores: SessionStore[] = [];
  afterEach(() => {
    while (stores.length > 0) stores.pop()?.close();
  });

  it("rejects SSE without Zone 2 credentials", async () => {
    const store = new SessionStore(60, 0);
    stores.push(store);
    const config = loadConfig({ VPNHUB_API_URL: "http://upstream.test", BFF_COOKIE_SECURE: "false" });
    const app = createApp({ config, store });

    const res = await app.request("/api/v1/vpns/1/logs?source=container");
    expect(res.status).toBe(401);
    expect(res.headers.get("x-vpnhub-auth-zone")).toBe("zone2");
  });

  it("injects Zone 2 headers, forwards SSE chunks unbuffered, and aborts upstream on client disconnect", async () => {
    const store = new SessionStore(60, 0);
    stores.push(store);
    const session = store.create({ z2: { keyId: "k1", keySecret: "s1" } });

    let upstreamAborted = false;
    let seenHeaders: Headers | undefined;
    let seenUrl = "";

    const app = createApp({
      config: loadConfig({ VPNHUB_API_URL: "http://upstream.test", BFF_COOKIE_SECURE: "false" }),
      store,
      fetchFn: async (input, init) => {
        seenUrl = String(input);
        seenHeaders = new Headers(init?.headers);
        init?.signal?.addEventListener("abort", () => {
          upstreamAborted = true;
        });

        const stream = new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(new TextEncoder().encode("data: line-1\n\n"));
          },
        });
        return new Response(stream, {
          status: 200,
          headers: { "Content-Type": "text/event-stream" },
        });
      },
    });

    const clientAbort = new AbortController();
    const res = await app.request("/api/v1/vpns/42/logs?source=daemon&tail=100&follow=true", {
      headers: { Cookie: `vpnhub_bff_session=${session.id}` },
      signal: clientAbort.signal,
    });

    expect(res.status).toBe(200);
    expect(seenUrl).toBe("http://upstream.test/api/v1/vpns/42/logs?source=daemon&tail=100&follow=true");
    expect(seenHeaders?.get("x-api-key")).toBe("k1");
    expect(seenHeaders?.get("x-api-secret")).toBe("s1");
    expect(res.headers.get("x-accel-buffering")).toBe("no");
    expect(res.headers.get("cache-control")).toContain("no-cache");

    const reader = res.body!.getReader();
    const first = await reader.read();
    expect(new TextDecoder().decode(first.value)).toBe("data: line-1\n\n");

    // Cancel reader (simulates client disconnect)
    await reader.cancel();
    expect(upstreamAborted).toBe(true);
  });
});

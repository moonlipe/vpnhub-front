import { Hono } from "hono";
import type { BffConfig } from "../config.js";
import { clearSessionCookie, getSessionFromContext, SessionStore } from "../session.js";
import { problemJson } from "../zones.js";

export interface SseRouteDeps {
  config: BffConfig;
  store: SessionStore;
  fetchFn?: typeof fetch;
}

export function createSseRoutes({ config, store, fetchFn = fetch }: SseRouteDeps): Hono {
  const app = new Hono();

  app.get("/api/v1/vpns/:id/logs", async (c) => {
    const session = getSessionFromContext(c, store, config);
    if (!session?.z2?.keyId || !session?.z2?.keySecret) {
      return problemJson(401, "Unauthorized", "Zone 2 operational API key required", {
        "X-VPNHUB-Auth-Zone": "zone2",
      });
    }

    const url = new URL(c.req.url);
    const upstreamUrl = `${config.apiUrl}${url.pathname}${url.search}`;

    const upstreamAbort = new AbortController();
    const onClientAbort = () => upstreamAbort.abort();

    if (c.req.raw.signal.aborted) {
      upstreamAbort.abort();
    } else {
      c.req.raw.signal.addEventListener("abort", onClientAbort, { once: true });
    }

    let upstream: Response;
    try {
      upstream = await fetchFn(upstreamUrl, {
        method: "GET",
        headers: {
          "X-API-Key": session.z2.keyId,
          "X-API-Secret": session.z2.keySecret,
          Accept: "text/event-stream",
        },
        signal: upstreamAbort.signal,
      });
    } catch (err) {
      c.req.raw.signal.removeEventListener("abort", onClientAbort);
      if (upstreamAbort.signal.aborted) {
        return new Response(null, { status: 499 });
      }
      const message = err instanceof Error ? err.message : "Unable to connect to log stream";
      return problemJson(502, "Bad Gateway", message);
    }

    if (upstream.status === 401) {
      c.req.raw.signal.removeEventListener("abort", onClientAbort);
      session.z2 = undefined;
      if (!session.z1) {
        store.delete(session.id);
        clearSessionCookie(c, config);
      }
      const errBody = await upstream.text();
      return new Response(errBody, {
        status: 401,
        headers: {
          "Content-Type": upstream.headers.get("content-type") ?? "application/problem+json",
          "X-VPNHUB-Auth-Zone": "zone2",
        },
      });
    }

    if (!upstream.ok || !upstream.body) {
      c.req.raw.signal.removeEventListener("abort", onClientAbort);
      const errBody = await upstream.text();
      return new Response(errBody, {
        status: upstream.status,
        headers: {
          "Content-Type": upstream.headers.get("content-type") ?? "application/problem+json",
        },
      });
    }

    const reader = upstream.body.getReader();
    const stream = new ReadableStream<Uint8Array>({
      async pull(controller) {
        try {
          const { done, value } = await reader.read();
          if (done) {
            c.req.raw.signal.removeEventListener("abort", onClientAbort);
            controller.close();
            return;
          }
          controller.enqueue(value);
        } catch {
          c.req.raw.signal.removeEventListener("abort", onClientAbort);
          controller.close();
        }
      },
      cancel() {
        c.req.raw.signal.removeEventListener("abort", onClientAbort);
        upstreamAbort.abort();
        void reader.cancel().catch(() => {});
      },
    });

    return new Response(stream, {
      status: 200,
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        "X-Accel-Buffering": "no",
        Connection: "keep-alive",
      },
    });
  });

  return app;
}

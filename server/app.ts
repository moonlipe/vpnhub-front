import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { Hono } from "hono";
import type { BffConfig } from "./config.js";
import { createAuthRoutes } from "./routes/auth.js";
import { createProxyRoutes } from "./routes/proxy.js";
import { createSseRoutes } from "./routes/sse.js";
import { SessionStore } from "./session.js";
import { problemJson } from "./zones.js";

export interface AppDeps {
  config: BffConfig;
  store: SessionStore;
  fetchFn?: typeof fetch;
}

const MIME_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
  ".ico": "image/x-icon",
};

export function createApp({ config, store, fetchFn = fetch }: AppDeps): Hono {
  const app = new Hono();

  app.get("/healthz", (c) => {
    return c.json({ status: "ok", service: "vpnhub-front" });
  });

  app.route("/bff", createAuthRoutes({ config, store, fetchFn }));
  app.route("/", createSseRoutes({ config, store, fetchFn }));
  app.route("/api/v1", createProxyRoutes({ config, store, fetchFn }));

  app.all("/api/*", () => problemJson(404, "Not Found", "Unknown API route"));
  app.all("/bff/*", () => problemJson(404, "Not Found", "Unknown BFF route"));

  const staticRoot = path.resolve(config.staticDir);

  app.get("*", async (c) => {
    const reqPath = decodeURIComponent(new URL(c.req.url).pathname);
    const normalized = path.posix.normalize(reqPath).replace(/^\/+/, "");
    const candidate = path.resolve(staticRoot, normalized);

    if (normalized && candidate.startsWith(staticRoot + path.sep)) {
      try {
        const info = await stat(candidate);
        if (info.isFile()) {
          const data = await readFile(candidate);
          const ext = path.extname(candidate).toLowerCase();
          const headers: Record<string, string> = {
            "Content-Type": MIME_TYPES[ext] ?? "application/octet-stream",
          };
          if (reqPath.startsWith("/assets/")) {
            headers["Cache-Control"] = "public, max-age=31536000, immutable";
          }
          return new Response(data, { status: 200, headers });
        }
      } catch {
        // Fall through to SPA index.html
      }
    }

    try {
      const indexHtml = await readFile(path.join(staticRoot, "index.html"));
      return new Response(indexHtml, {
        status: 200,
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "no-cache",
        },
      });
    } catch {
      return c.text("Frontend build not found. Run npm run build.", 404);
    }
  });

  return app;
}

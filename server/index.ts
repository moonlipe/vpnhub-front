import { existsSync } from "node:fs";
import { serve } from "@hono/node-server";
import { createApp } from "./app.js";
import { loadConfig } from "./config.js";
import { SessionStore } from "./session.js";

if (existsSync(".env") && typeof process.loadEnvFile === "function") {
  process.loadEnvFile(".env");
}

const config = loadConfig();
const store = new SessionStore(config.sessionTtlSeconds);
const app = createApp({ config, store });

const server = serve(
  {
    fetch: app.fetch,
    port: config.port,
  },
  (info) => {
    console.log(
      `[vpnhub-front] BFF listening on http://0.0.0.0:${info.port} -> ${config.apiUrl} (cookieSecure=${config.cookieSecure})`,
    );
  },
);

function shutdown(signal: string) {
  console.log(`[vpnhub-front] Received ${signal}, shutting down...`);
  store.close();
  server.close(() => {
    process.exit(0);
  });
  if ("closeAllConnections" in server && typeof server.closeAllConnections === "function") {
    server.closeAllConnections();
  }
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));

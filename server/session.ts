import { randomBytes } from "node:crypto";
import type { Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import type { BffConfig } from "./config.js";

export interface Zone1Credentials {
  token: string;
  expiresAt?: string;
}

export interface Zone2Credentials {
  keyId: string;
  keySecret: string;
}

export interface BffSession {
  id: string;
  createdAt: number;
  lastAccessAt: number;
  expiresAt: number;
  z1?: Zone1Credentials;
  z2?: Zone2Credentials;
}

export interface PublicSessionStatus {
  zone1: boolean;
  zone1_expires_at?: string;
  zone2: boolean;
  zone2_key_id?: string;
}

export class SessionStore {
  private readonly sessions = new Map<string, BffSession>();
  private readonly ttlMs: number;
  private sweepTimer: ReturnType<typeof setInterval> | null = null;

  constructor(ttlSeconds: number, sweepIntervalMs = 5 * 60 * 1000) {
    this.ttlMs = ttlSeconds * 1000;
    if (sweepIntervalMs > 0) {
      this.sweepTimer = setInterval(() => this.pruneExpired(), sweepIntervalMs);
      this.sweepTimer.unref();
    }
  }

  get size(): number {
    return this.sessions.size;
  }

  create(initial?: { z1?: Zone1Credentials; z2?: Zone2Credentials }, now = Date.now()): BffSession {
    const id = randomBytes(32).toString("base64url");
    const session: BffSession = {
      id,
      createdAt: now,
      lastAccessAt: now,
      expiresAt: now + this.ttlMs,
      z1: initial?.z1 ? { ...initial.z1 } : undefined,
      z2: initial?.z2 ? { ...initial.z2 } : undefined,
    };
    this.sessions.set(id, session);
    return session;
  }

  get(id: string | undefined, now = Date.now()): BffSession | undefined {
    if (!id) return undefined;
    const session = this.sessions.get(id);
    if (!session) return undefined;
    if (now >= session.expiresAt) {
      this.sessions.delete(id);
      return undefined;
    }
    session.lastAccessAt = now;
    session.expiresAt = now + this.ttlMs;
    return session;
  }

  rotate(oldId: string | undefined, next: { z1?: Zone1Credentials; z2?: Zone2Credentials }, now = Date.now()): BffSession {
    if (oldId) this.sessions.delete(oldId);
    return this.create(next, now);
  }

  delete(id: string | undefined): void {
    if (id) this.sessions.delete(id);
  }

  pruneExpired(now = Date.now()): number {
    let removed = 0;
    for (const [id, session] of this.sessions.entries()) {
      if (now >= session.expiresAt) {
        this.sessions.delete(id);
        removed += 1;
      }
    }
    return removed;
  }

  close(): void {
    if (this.sweepTimer) {
      clearInterval(this.sweepTimer);
      this.sweepTimer = null;
    }
  }
}

export function toPublicStatus(session: BffSession | undefined): PublicSessionStatus {
  return {
    zone1: Boolean(session?.z1?.token),
    zone1_expires_at: session?.z1?.expiresAt,
    zone2: Boolean(session?.z2?.keyId && session?.z2?.keySecret),
    zone2_key_id: session?.z2?.keyId,
  };
}

export function getSessionFromContext(c: Context, store: SessionStore, config: BffConfig): BffSession | undefined {
  const id = getCookie(c, config.cookieName);
  return store.get(id);
}

export function setSessionCookie(c: Context, config: BffConfig, sessionId: string): void {
  setCookie(c, config.cookieName, sessionId, {
    httpOnly: true,
    sameSite: "Lax",
    secure: config.cookieSecure,
    path: "/",
    maxAge: config.sessionTtlSeconds,
  });
}

export function clearSessionCookie(c: Context, config: BffConfig): void {
  deleteCookie(c, config.cookieName, {
    httpOnly: true,
    sameSite: "Lax",
    secure: config.cookieSecure,
    path: "/",
  });
}

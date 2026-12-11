import "server-only";

import { createHash } from "node:crypto";

import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";

/**
 * Per-visitor limits for `POST /api/pay`. The demo PIN is printed on the pay
 * screen, so this, not the PIN, is what stops one visitor draining the demo
 * wallet. Every attempt counts, wrong PINs included.
 */
export const PER_MINUTE = 5;
export const PER_DAY = 40;

export type RateLimitResult =
  | { kind: "ok" }
  /** Upstash isn't set up and this is development: let it through, warn once. */
  | { kind: "skipped" }
  | { kind: "limited"; retryAfterSeconds: number }
  /** Upstash didn't answer in time or errored. Payments stop rather than run unlimited. */
  | { kind: "unavailable" }
  /** Upstash isn't set up in production. */
  | { kind: "misconfigured" };

type Limiters = { minute: Ratelimit; day: Ratelimit };
let limiters: Limiters | null | undefined;
let warned = false;

function getLimiters(env: Record<string, string | undefined>): Limiters | null {
  if (limiters !== undefined) return limiters;
  const url = env.UPSTASH_REDIS_REST_URL?.trim();
  const token = env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (!url || !token) {
    limiters = null;
    return null;
  }
  const redis = new Redis({ url, token });
  // Built once per server instance, so the ephemeral cache can turn away a
  // visitor who is already over the limit without a Redis round trip.
  limiters = {
    minute: new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(PER_MINUTE, "1 m"),
      prefix: "xcept:pay:minute",
      timeout: 3000,
    }),
    day: new Ratelimit({
      redis,
      limiter: Ratelimit.fixedWindow(PER_DAY, "1 d"),
      prefix: "xcept:pay:day",
      timeout: 3000,
    }),
  };
  return limiters;
}

/**
 * The visitor's address. On Vercel the platform sets `x-forwarded-for`
 * (first entry is the client) and `x-real-ip`. Locally both may be missing.
 */
export function clientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || headers.get("x-real-ip")?.trim() || "unknown";
}

/** Redis keys hold a hash of the address, not the address itself. */
export function visitorKey(ip: string): string {
  return createHash("sha256").update(`xcept-pay:${ip}`).digest("hex").slice(0, 32);
}

/** Check (and count) one payment attempt from this request's visitor. */
export async function checkRateLimit(
  headers: Headers,
  env: Record<string, string | undefined> = process.env,
): Promise<RateLimitResult> {
  const l = getLimiters(env);
  if (!l) {
    if (env.NODE_ENV === "production") return { kind: "misconfigured" };
    if (!warned) {
      warned = true;
      console.warn(
        "[api/pay] UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN not set: rate limiting is OFF (development only)",
      );
    }
    return { kind: "skipped" };
  }

  const key = visitorKey(clientIp(headers));
  try {
    const [minute, day] = await Promise.all([l.minute.limit(key), l.day.limit(key)]);
    // The library lets a request through when Redis is slow ("timeout").
    // For a wallet that pays out, a limit we couldn't check is no limit: stop.
    if (minute.reason === "timeout" || day.reason === "timeout") return { kind: "unavailable" };
    const blocked = [minute, day].filter((r) => !r.success);
    if (blocked.length === 0) return { kind: "ok" };
    const reset = Math.max(...blocked.map((r) => r.reset));
    return { kind: "limited", retryAfterSeconds: Math.max(1, Math.ceil((reset - Date.now()) / 1000)) };
  } catch {
    return { kind: "unavailable" };
  }
}

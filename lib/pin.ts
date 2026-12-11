import "server-only";

import { createHash, timingSafeEqual } from "node:crypto";

import { ConfigError } from "@/lib/chain";

/**
 * The demo PIN: four digits from DEMO_PIN. It is printed on the pay screen on
 * purpose (it only gates the demo), so it is public by design; it is still read
 * on the server so it can change without a rebuild. Never log it.
 */
export function readDemoPin(env: Record<string, string | undefined> = process.env): string {
  const pin = env.DEMO_PIN?.trim();
  if (!pin) throw new ConfigError("DEMO_PIN", "is not set");
  if (!/^\d{4}$/.test(pin)) throw new ConfigError("DEMO_PIN", "must be exactly four digits");
  return pin;
}

/**
 * Compare a typed PIN with the demo PIN in constant time. Both sides are
 * hashed first so the comparison never depends on where they differ, or on
 * their lengths.
 */
export function pinMatches(given: string, expected: string): boolean {
  const a = createHash("sha256").update(given, "utf8").digest();
  const b = createHash("sha256").update(expected, "utf8").digest();
  return timingSafeEqual(a, b);
}

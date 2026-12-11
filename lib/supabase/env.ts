/**
 * Public Supabase settings. Both are safe in the browser: row-level security
 * protects the tables. Written as literal `process.env.NEXT_PUBLIC_…` reads so
 * Next.js inlines them into client bundles.
 */
export function getSupabasePublicEnv(): { url: string; publishableKey: string } | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();
  if (!url || !publishableKey) return null;
  return { url, publishableKey };
}

export class SupabaseConfigError extends Error {
  constructor(variable: string) {
    // Names the variable, never its value.
    super(`${variable} is not set`);
    this.name = "SupabaseConfigError";
  }
}

export function requireSupabasePublicEnv() {
  const env = getSupabasePublicEnv();
  if (!env) {
    throw new SupabaseConfigError(
      "NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
    );
  }
  return env;
}

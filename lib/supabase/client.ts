import { createBrowserClient } from "@supabase/ssr";

import type { Database } from "./database.types";
import { requireSupabasePublicEnv } from "./env";

/**
 * Supabase client for Client Components. It reads and writes the session in
 * cookies, so the server sees the same signed-in user. Phase 6 uses it for
 * realtime payments. `createBrowserClient` returns one shared instance.
 */
export function createClient() {
  const { url, publishableKey } = requireSupabasePublicEnv();
  return createBrowserClient<Database>(url, publishableKey);
}

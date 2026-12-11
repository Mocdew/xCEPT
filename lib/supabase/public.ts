import "server-only";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "./database.types";
import { requireSupabasePublicEnv } from "./env";

export type PublicClient = SupabaseClient<Database>;

let client: PublicClient | undefined;

/**
 * Server-side Supabase client with the publishable key and no session: what
 * an anonymous customer may see, and nothing more. The customer pages use it
 * to call the security-definer lookups (get_public_merchant,
 * get_public_receipt), which return only safe fields. No cookies are read, so
 * it never ties a customer page to a merchant's sign-in.
 */
export function getPublicClient(): PublicClient {
  if (client) return client;
  const { url, publishableKey } = requireSupabasePublicEnv();
  client = createClient<Database>(url, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  return client;
}

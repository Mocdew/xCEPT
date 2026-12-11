import "server-only";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "./database.types";
import { SupabaseConfigError } from "./env";

export type AdminClient = SupabaseClient<Database>;

let admin: AdminClient | undefined;

/**
 * Server-only Supabase client with the secret key. It BYPASSES row-level
 * security, so use it only in server code that decides for itself what may be
 * read or written (e.g. /api/pay looking up a merchant's wallet). Never import
 * it from a Client Component; `server-only` makes that a build error.
 *
 * Built lazily so `next build` never needs the secret.
 */
export function getAdminClient(): AdminClient {
  if (admin) return admin;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const secretKey = process.env.SUPABASE_SECRET_KEY?.trim();
  if (!url) throw new SupabaseConfigError("NEXT_PUBLIC_SUPABASE_URL");
  if (!secretKey) throw new SupabaseConfigError("SUPABASE_SECRET_KEY");

  admin = createClient<Database>(url, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  return admin;
}

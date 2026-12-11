import "server-only";

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { connection } from "next/server";

import type { Database } from "./database.types";
import { requireSupabasePublicEnv } from "./env";

/**
 * Supabase client for Server Components, Server Actions and Route Handlers,
 * acting as the signed-in user (row-level security applies).
 *
 * Create a new one per request; never share it. Reading `cookies()` makes the
 * caller request-time, so with Cache Components keep it behind <Suspense>.
 */
export async function createClient() {
  // Read the request first: during prerendering this is where the render
  // stops (it's request-time), before any env check can fail the build.
  const cookieStore = await cookies();
  // Supabase reads the clock (session expiry) as soon as it loads the session.
  // With Partial Prefetching, cookies() alone lets that run inside a prefetch,
  // which Next.js flags; connection() keeps every auth read at request time.
  await connection();
  const { url, publishableKey } = requireSupabasePublicEnv();

  return createServerClient<Database>(url, publishableKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Server Components can't set cookies. That's fine: proxy.ts
          // refreshes the session on every page request and writes the cookies.
        }
      },
    },
  });
}

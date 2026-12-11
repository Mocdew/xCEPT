import { createServerClient } from "@supabase/ssr";
import { isAuthRetryableFetchError } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";

import { authRedirect } from "@/lib/auth-routes";

import type { Database } from "./database.types";
import { getSupabasePublicEnv } from "./env";

/**
 * Refresh the Supabase session cookie on every page request, then redirect
 * signed-out visitors away from protected pages (and signed-in ones away from
 * /login). Follows the @supabase/ssr guidance for Next.js proxy/middleware.
 */
export async function updateSession(request: NextRequest) {
  const env = getSupabasePublicEnv();
  if (!env) {
    // Not configured yet: nobody can be signed in. The login page says so.
    const to = authRedirect(request.nextUrl.pathname, false);
    return to ? NextResponse.redirect(new URL(to, request.url)) : NextResponse.next({ request });
  }

  let response = NextResponse.next({ request });

  const supabase = createServerClient<Database>(env.url, env.publishableKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }
        // Cache-Control and friends, so a CDN never caches a response that sets auth cookies.
        for (const [key, value] of Object.entries(headers)) response.headers.set(key, value);
      },
    },
  });

  // Nothing may run between creating the client and this call: it is what
  // refreshes an expired session and triggers setAll above.
  // null: we couldn't tell (Supabase unreachable). Then don't redirect either
  // way; the page checks again and shows its own error.
  let signedIn: boolean | null;
  try {
    const { data, error } = await supabase.auth.getClaims();
    signedIn = error && isAuthRetryableFetchError(error) ? null : !!data?.claims?.sub;
  } catch {
    signedIn = null;
  }
  if (signedIn === null) return response;

  const to = authRedirect(request.nextUrl.pathname, signedIn);
  if (!to) return response;

  // Carry any refreshed or cleared auth cookies onto the redirect.
  const redirect = NextResponse.redirect(new URL(to, request.url));
  for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
  const cacheControl = response.headers.get("cache-control");
  if (cacheControl) redirect.headers.set("cache-control", cacheControl);
  return redirect;
}

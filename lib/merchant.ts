import "server-only";

import { isAuthRetryableFetchError } from "@supabase/supabase-js";
import { redirect } from "next/navigation";
import { cache } from "react";

import { LOGIN_PATH } from "@/lib/auth-routes";
import { createClient } from "@/lib/supabase/server";

/** What the dashboard may show about the signed-in merchant. */
export type SignedInMerchant = {
  id: string;
  name: string;
  area: string | null;
  walletAddress: string | null;
};

/**
 * Data access for the signed-in merchant's own row. Reads the session cookie,
 * so it's request-time: call it from a component behind <Suspense>.
 *
 * Redirects to /login when nobody is signed in (or the session is invalid). Returns null when the user is
 * signed in but has no merchant row (the migration ran after they signed up and
 * before its backfill, say). Throws on a database error.
 *
 * Wrapped in React's cache(), so several components in one render share one read.
 */
export const getSignedInMerchant = cache(loadSignedInMerchant);

async function loadSignedInMerchant(): Promise<SignedInMerchant | null> {
  const supabase = await createClient();

  const { data: claims, error: claimsError } = await supabase.auth.getClaims();
  // Supabase unreachable is not "signed out": show the error page (with retry)
  // instead of bouncing a signed-in merchant to /login.
  if (claimsError && isAuthRetryableFetchError(claimsError)) {
    throw new Error("Could not reach Supabase auth");
  }
  const userId = claims?.claims?.sub;
  if (!userId) redirect(LOGIN_PATH);

  // RLS already limits this to the user's own row; the filter makes it explicit.
  const { data, error } = await supabase
    .from("merchants")
    .select("id, name, area, wallet_address")
    .eq("owner", userId)
    .maybeSingle();
  if (error) throw new Error(`Could not load the merchant: ${error.code ?? "unknown"}`);
  if (!data) return null;

  return { id: data.id, name: data.name, area: data.area, walletAddress: data.wallet_address };
}

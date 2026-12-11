import "server-only";

import { connection } from "next/server";
import { cache } from "react";

import { getAdminClient } from "@/lib/supabase/admin";

/** What the dashboard may show about the demo shop. */
export type DemoMerchant = {
  id: string;
  name: string;
  area: string | null;
  walletAddress: string | null;
};

/**
 * The shop the dashboard shows. There is no sign-in: the demo runs one shop,
 * the oldest merchant row (Mama T's Kitchen), read with the secret key on the
 * server. Request-time, so call it from a component behind <Suspense>.
 *
 * Returns null when there's no merchant row at all. Throws on a database error.
 * Wrapped in React's cache(), so several components in one render share one read.
 */
export const getDemoMerchant = cache(loadDemoMerchant);

async function loadDemoMerchant(): Promise<DemoMerchant | null> {
  // Prerendering stops here: the shop (and its saved wallet) is read per request.
  await connection();
  const { data, error } = await getAdminClient()
    .from("merchants")
    .select("id, name, area, wallet_address")
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`Could not load the merchant: ${error.code ?? "unknown"}`);
  if (!data) return null;

  return { id: data.id, name: data.name, area: data.area, walletAddress: data.wallet_address };
}

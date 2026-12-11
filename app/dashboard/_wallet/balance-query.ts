import { queryOptions } from "@tanstack/react-query";

import type { BalanceResponse } from "@/app/api/balance/route";

/** How often the dashboard re-reads the balance, as the concept describes. */
export const BALANCE_REFRESH_MS = 4000;

export class BalanceReadError extends Error {
  constructor(readonly status: number) {
    super(`balance read failed: ${status}`);
    this.name = "BalanceReadError";
  }
}

async function fetchBalance(signal: AbortSignal): Promise<BalanceResponse> {
  const res = await fetch("/api/balance", { cache: "no-store", signal });
  if (!res.ok) throw new BalanceReadError(res.status);
  return (await res.json()) as BalanceResponse;
}

/** The saved address's test cNGN balance, polled from the server. */
export function balanceQuery(address: string) {
  return queryOptions({
    queryKey: ["cngn-balance", address.toLowerCase()],
    queryFn: ({ signal }) => fetchBalance(signal),
    refetchInterval: BALANCE_REFRESH_MS,
    // Signed out (401) or no wallet saved (409) won't fix themselves in a second.
    retry: (failures, err) => !(err instanceof BalanceReadError && [401, 409].includes(err.status)) && failures < 1,
  });
}

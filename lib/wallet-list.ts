import type { Connector } from "wagmi";

/** Rabby first, then MetaMask, then every other wallet that announced itself. */
export const WALLET_ORDER = ["io.rabby", "io.metamask", "io.metamask.flask"];

/**
 * The wallets this browser offers, in WALLET_ORDER: every wallet that
 * announced itself (EIP-6963) by name, or else the plain injected one
 * (window.ethereum) if there is one. Empty when there's no wallet at all.
 */
export async function findWallets(connectors: readonly Connector[]): Promise<Connector[]> {
  const usable = await Promise.all(
    connectors.map(async (c) => ((await c.getProvider().catch(() => undefined)) ? c : null)),
  );
  const found = usable.filter((c): c is Connector => c !== null);
  const named = found.filter((c) => c.id !== "injected");
  const list = named.length > 0 ? named : found;
  const rank = (c: Connector) => {
    const i = WALLET_ORDER.indexOf(c.id);
    return i === -1 ? WALLET_ORDER.length : i;
  };
  return [...list].sort((a, b) => rank(a) - rank(b));
}

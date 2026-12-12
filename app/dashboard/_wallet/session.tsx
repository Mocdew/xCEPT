"use client";

import { createContext, use, useCallback, useMemo, useState, type ReactNode } from "react";
import { useConnection, useDisconnect } from "wagmi";

import type { Shop } from "@/lib/merchant";
import { sameAddress } from "@/lib/wallet";

type Session = {
  /** The shop signed in on this page, or null. Held in memory only. */
  shop: Shop | null;
  signIn: (shop: Shop) => void;
  /** Forget the shop and disconnect the wallet from xCEPT. */
  signOut: () => void;
};

const SessionContext = createContext<Session | null>(null);

/**
 * The merchant's sign-in, for this page only. It's plain React state: no
 * cookie, no localStorage, nothing on disk. It survives moving between the
 * Payments and Counter display tabs (it sits in the dashboard layout), and
 * goes the moment the page is closed or reloaded.
 *
 * The wallet is the login, so MetaMask disconnecting, or switching to another
 * account, signs the merchant out.
 */
export function ShopSessionProvider({ children }: { children: ReactNode }) {
  const [shop, setShop] = useState<Shop | null>(null);
  const connection = useConnection();
  const { mutate: disconnect } = useDisconnect();

  const walletGone =
    !!shop &&
    (connection.status === "disconnected" ||
      (connection.status === "connected" && !sameAddress(connection.address, shop.walletAddress)));

  // Forget the shop as soon as its wallet goes, so connecting again means signing in again.
  // (Set during render, React's pattern for state that follows other state: no extra effect pass.)
  if (walletGone) setShop(null);

  const signOut = useCallback(() => {
    setShop(null);
    disconnect();
  }, [disconnect]);

  const value = useMemo<Session>(
    () => ({ shop: walletGone ? null : shop, signIn: setShop, signOut }),
    [shop, walletGone, signOut],
  );
  return <SessionContext value={value}>{children}</SessionContext>;
}

export function useShopSession(): Session {
  const session = use(SessionContext);
  if (!session) throw new Error("useShopSession must be used inside <Providers>");
  return session;
}

"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo } from "react";

import { formatInteger, formatNairaUnits } from "@/lib/format";
import { sameAddress } from "@/lib/wallet";
import { walletLabel } from "@/lib/wallet-list";

import { useFeed } from "../_live/feed";
import { landingFigure, unitsToKobo, useLandingFigure } from "../_live/landing-ui";
import { BalanceView, type BalanceReading } from "../_ui/balance";
import { QrCardView } from "../_ui/qr";
import { Topbar, WalletChip, type Tab } from "../_ui/topbar";
import { balanceQuery } from "./balance-query";
import { useMerchantWallet } from "./connect-flow";
import { useShopSession } from "./session";

/** The topbar, with the signed-in wallet's chip and Sign out. */
export function LiveTopbar({ tab, saved }: { tab: Tab; saved: string | null }) {
  const { view } = useMerchantWallet(saved);
  const { shop, signOut } = useShopSession();
  return (
    <Topbar
      tab={tab}
      chip={view.chip && <WalletChip {...view.chip} />}
      end={
        shop && (
          <button className="btn btn--ghost" type="button" onClick={signOut}>
            Sign out
          </button>
        )
      }
    />
  );
}

/**
 * The balance block, wired to MetaMask (connect) and the server (balance).
 * When a payment lands, the figure counts up to the new balance.
 */
export function LiveBalance({ saved }: { saved: string | null }) {
  const wallet = useMerchantWallet(saved);
  const { view } = wallet;
  const { target, onLand } = useFeed();
  const targetRef = useMemo(() => target("balance"), [target]);
  const queryClient = useQueryClient();

  // A payment just landed: read the chain again now, rather than at the next tick.
  useEffect(
    () => onLand(() => void queryClient.invalidateQueries({ queryKey: ["cngn-balance"] })),
    [onLand, queryClient],
  );

  const query = useQuery({
    ...balanceQuery(saved ?? ""),
    enabled: !!saved && view.balance === "ready",
  });

  // A read for a different address (the saved one just changed) doesn't count.
  const data = query.data && sameAddress(query.data.address, saved) ? query.data : undefined;
  const kobo = useMemo(
    () => (data ? { kobo: unitsToKobo(data.balance, data.decimals), block: Number(data.blockNumber) } : null),
    [data],
  );
  const counted = useLandingFigure(kobo);
  const reading: BalanceReading = data
    ? {
        status: "ok",
        figure: landingFigure(kobo, counted, formatNairaUnits(BigInt(data.balance), data.decimals)),
        block: formatInteger(BigInt(data.blockNumber)),
        readAt: query.dataUpdatedAt,
      }
    : query.isError
      ? { status: "error" }
      : { status: "loading" };

  return (
    <BalanceView
      state={view.balance}
      steps={wallet.steps}
      message={wallet.message}
      wrongNetwork={view.wrongNetwork}
      reading={reading}
      onConnect={() => wallet.connect()}
      onSwitch={wallet.switchNetwork}
      choices={wallet.choices?.map((c) => ({ uid: c.uid, name: walletLabel(c), icon: c.icon }))}
      onChoose={(uid) => {
        const picked = wallet.choices?.find((c) => c.uid === uid);
        if (picked) wallet.connect(picked);
      }}
      onCancelChoice={wallet.cancelChoice}
      targetRef={targetRef}
    />
  );
}

/** The QR card, locked until a wallet is saved. */
export function LiveQrCard({
  saved,
  merchantName,
  payUrl,
}: {
  saved: string | null;
  merchantName: string;
  payUrl: string | null;
}) {
  const { view } = useMerchantWallet(saved);
  return <QrCardView merchantName={merchantName} payUrl={payUrl} locked={view.qrLocked} hint={view.qrHint} />;
}

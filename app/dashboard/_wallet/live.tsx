"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo } from "react";

import { formatInteger, formatNairaUnits } from "@/lib/format";
import { sameAddress } from "@/lib/wallet";

import { useFeed } from "../_live/feed";
import { landingFigure, unitsToKobo, useLandingFigure } from "../_live/landing-ui";
import { BalanceView, MismatchNotice, SavedWalletNote, type BalanceReading } from "../_ui/balance";
import { QrCardView } from "../_ui/qr";
import { Topbar, WalletChip, type Tab } from "../_ui/topbar";
import { BalanceReadError, balanceQuery } from "./balance-query";
import { useMerchantWallet } from "./connect-flow";

/** The topbar, with the wallet chip worked out from the saved address and MetaMask. */
export function LiveTopbar({ tab, saved }: { tab: Tab; saved: string | null }) {
  const { view } = useMerchantWallet(saved);
  return <Topbar tab={tab} chip={view.chip && <WalletChip {...view.chip} />} />;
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
      ? { status: "error", signedOut: query.error instanceof BalanceReadError && query.error.status === 401 }
      : { status: "loading" };

  return (
    <BalanceView
      state={view.balance}
      steps={wallet.steps}
      message={wallet.message}
      wrongNetwork={view.wrongNetwork}
      reading={reading}
      onConnect={wallet.connect}
      onSwitch={wallet.switchNetwork}
      targetRef={targetRef}
    >
      {view.mismatch ? (
        <MismatchNotice
          metamaskAddress={view.mismatch.metamaskAddress}
          savedAddress={view.mismatch.savedAddress}
          busy={wallet.adopting}
          message={wallet.adoptMessage}
          onAdopt={wallet.adoptAccount}
        />
      ) : (
        saved &&
        wallet.metamaskAway && (
          <SavedWalletNote
            savedAddress={saved}
            busy={wallet.checking}
            message={wallet.checkMessage}
            onCheck={wallet.checkInMetaMask}
          />
        )
      )}
    </BalanceView>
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

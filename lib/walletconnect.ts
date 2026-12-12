import type { CreateConnectorFn } from "wagmi";
import { walletConnect } from "wagmi/connectors/walletConnect";

/** The Reown project ID (dashboard.reown.com). Public: it ships to the browser. */
const PROJECT_ID = process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID?.trim() ?? "";

/** What a wallet app shows when it asks to connect. */
const description = "Take naira stablecoin payments on BNB Smart Chain Testnet. Test tokens, no real money.";

/**
 * WalletConnect, so a wallet app on a phone (Rabby Mobile, MetaMask, Trust,
 * OKX, Bitget…) can pay or sign in: on a phone it opens a list of wallet apps,
 * on a computer a QR code the phone scans. Empty when there's no project ID,
 * and then the site works with browser wallets only.
 */
export function walletConnectConnectors(): CreateConnectorFn[] {
  if (!PROJECT_ID) return [];
  const url = typeof window === "undefined" ? "https://xcept.app" : window.location.origin;
  return [
    walletConnect({
      projectId: PROJECT_ID,
      showQrModal: true,
      metadata: { name: "xCEPT", description, url, icons: [`${url}/icon.svg`] },
      qrModalOptions: { themeMode: "light" },
    }),
  ];
}

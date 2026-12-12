import { bscTestnet } from "viem/chains";
import { createConfig, fallback, http, injected } from "wagmi";

import { walletConnectConnectors } from "./walletconnect";

/**
 * Browser-side wallet config for the dashboard: BNB Smart Chain Testnet only,
 * any browser wallet. The shop signs in with it (connect, add and switch to
 * chain 97, sign one message) and it says which account is active. Balances
 * are read on the server.
 */
export const wagmiConfig = createConfig({
  chains: [bscTestnet],
  // window.ethereum, for a wallet that doesn't announce itself, and
  // WalletConnect for a wallet app on a phone.
  connectors: [injected(), ...walletConnectConnectors()],
  // Every wallet that announces itself through EIP-6963 (Rabby "io.rabby",
  // MetaMask "io.metamask", Coinbase, Trust…) shows up as its own connector,
  // even when another wallet has taken window.ethereum.
  multiInjectedProviderDiscovery: true,
  ssr: true,
  transports: {
    [bscTestnet.id]: fallback([
      http("https://data-seed-prebsc-1-s1.bnbchain.org:8545"),
      http("https://data-seed-prebsc-2-s1.bnbchain.org:8545"),
      http("https://bsc-testnet-rpc.publicnode.com"),
    ]),
  },
});

declare module "wagmi" {
  interface Register {
    config: typeof wagmiConfig;
  }
}

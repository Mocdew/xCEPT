import { bscTestnet } from "viem/chains";
import { createConfig, fallback, http, injected } from "wagmi";

/**
 * Browser-side wallet config: BNB Smart Chain Testnet only, MetaMask only.
 * The dashboard uses it to connect MetaMask, add and switch to chain 97, and
 * read which account is active. Balances are read on the server.
 */
export const wagmiConfig = createConfig({
  chains: [bscTestnet],
  connectors: [injected({ target: "metaMask" })],
  // MetaMask also announces itself through EIP-6963 (id "io.metamask"), which
  // finds it even when another wallet has taken window.ethereum.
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

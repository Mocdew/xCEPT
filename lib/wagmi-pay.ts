import { bscTestnet } from "viem/chains";
import { createConfig, fallback, http, injected } from "wagmi";

/**
 * The customer's wallet on the pay page: BNB Smart Chain Testnet only, and
 * any browser wallet. Every wallet that announces itself (EIP-6963: Rabby,
 * MetaMask, Coinbase, …) becomes its own connector, and the plain injected
 * connector covers wallet apps' built-in browsers (Trust, MetaMask mobile)
 * that only set window.ethereum.
 *
 * Separate from lib/wagmi.ts (the merchant's dashboard), which only looks for
 * MetaMask for now.
 */
export const payWagmiConfig = createConfig({
  chains: [bscTestnet],
  connectors: [injected()],
  multiInjectedProviderDiscovery: true,
  // Two balance reads per payment: plain eth_calls, no Multicall3 contract in between.
  batch: { multicall: false },
  ssr: true,
  transports: {
    [bscTestnet.id]: fallback([
      http("https://data-seed-prebsc-1-s1.bnbchain.org:8545"),
      http("https://data-seed-prebsc-2-s1.bnbchain.org:8545"),
      http("https://bsc-testnet-rpc.publicnode.com"),
    ]),
  },
});

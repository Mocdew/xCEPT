"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { WagmiProvider } from "wagmi";

import { wagmiConfig } from "@/lib/wagmi";

import { LiveFeedProvider } from "./_live/feed";
import { ConnectFlowProvider } from "./_wallet/connect-flow";

let browserQueryClient: QueryClient | undefined;

// A fresh client per server render; one shared client in the browser.
function getQueryClient() {
  if (typeof window === "undefined") return new QueryClient();
  browserQueryClient ??= new QueryClient();
  return browserQueryClient;
}

/**
 * Wallet and data providers for the merchant screens. They sit in the
 * dashboard layout, so MetaMask's connection and a connect in progress carry
 * over between the Payments and Counter display tabs, and so does the live
 * payments feed (a landing that's waiting plays on whichever tab is showing).
 */
export function Providers({ children }: { children: ReactNode }) {
  return (
    <WagmiProvider config={wagmiConfig}>
      <QueryClientProvider client={getQueryClient()}>
        <ConnectFlowProvider>
          <LiveFeedProvider>{children}</LiveFeedProvider>
        </ConnectFlowProvider>
      </QueryClientProvider>
    </WagmiProvider>
  );
}

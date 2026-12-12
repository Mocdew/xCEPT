import { describe, expect, it } from "vitest";

import { QR_HINT, deriveWalletView, type MetaMaskState } from "./wallet-view";

const SAVED = "0x52908400098527886E0F7030069857D2E4169EE7";
const OTHER = "0x8617E340B3D01FA5F11F306F4090FD50E238070D";

const away: MetaMaskState = { status: "disconnected" };
const on = (address: string, chainId: number): MetaMaskState => ({ status: "connected", address, chainId });

describe("deriveWalletView", () => {
  it("asks to connect when nothing is saved and MetaMask is away", () => {
    const v = deriveWalletView({ saved: null, metamask: away, connecting: false });
    expect(v.balance).toBe("disconnected");
    expect(v.chip).toBeNull();
    expect(v.qrLocked).toBe(true);
    expect(v.qrHint).toBe("Connect a wallet first, so payments have somewhere to land.");
    expect(v.mismatch).toBeNull();
  });

  it("shows the wrong-network state before anything is saved", () => {
    const v = deriveWalletView({ saved: null, metamask: on(OTHER, 1), connecting: false });
    expect(v.balance).toBe("wrongnet");
    expect(v.wrongNetwork).toBe("Ethereum Mainnet");
    expect(v.chip).toEqual({ state: "wrongnet", address: OTHER, network: "Ethereum Mainnet" });
    expect(v.qrLocked).toBe(true);
    expect(v.qrHint).toMatch(/^Switch your wallet to BSC Testnet first/);
  });

  it("still asks to connect when MetaMask is on BSC Testnet but nothing is saved", () => {
    const v = deriveWalletView({ saved: null, metamask: on(OTHER, 97), connecting: false });
    expect(v.balance).toBe("disconnected");
  });

  it("shows the connect steps while connecting, whatever else is true", () => {
    const v = deriveWalletView({ saved: SAVED, metamask: on(OTHER, 1), connecting: true });
    expect(v.balance).toBe("connecting");
    expect(v.qrLocked).toBe(true);
    expect(v.qrHint).toBe("Connecting your wallet…");
    expect(v.chip).toBeNull();
    expect(v.mismatch).toBeNull();
  });

  it("is ready from the saved address alone, without MetaMask", () => {
    const v = deriveWalletView({ saved: SAVED, metamask: away, connecting: false });
    expect(v.balance).toBe("ready");
    expect(v.qrLocked).toBe(false);
    expect(v.qrHint).toBe(QR_HINT);
    expect(v.chip).toEqual({ state: "ready", address: SAVED, network: "BSC Testnet" });
    expect(v.mismatch).toBeNull();
  });

  it("stays ready when MetaMask is on another network, since payments land on BSC Testnet anyway", () => {
    const v = deriveWalletView({ saved: SAVED, metamask: on(SAVED, 1), connecting: false });
    expect(v.balance).toBe("ready");
    expect(v.mismatch).toBeNull();
  });

  it("flags a different MetaMask account, ignoring letter case for the same one", () => {
    const differs = deriveWalletView({ saved: SAVED, metamask: on(OTHER, 97), connecting: false });
    expect(differs.mismatch).toEqual({ metamaskAddress: OTHER, savedAddress: SAVED });
    expect(differs.balance).toBe("ready");

    const same = deriveWalletView({ saved: SAVED, metamask: on(SAVED.toLowerCase(), 97), connecting: false });
    expect(same.mismatch).toBeNull();
  });

  it("doesn't flag a mismatch while MetaMask is still reconnecting", () => {
    const v = deriveWalletView({
      saved: SAVED,
      metamask: { status: "reconnecting", address: OTHER, chainId: 97 },
      connecting: false,
    });
    expect(v.mismatch).toBeNull();
  });
});

import { describe, expect, it } from "vitest";

import { NO_METAMASK, connectErrorMessage, openShopErrorMessage } from "./wallet-errors";

describe("connectErrorMessage", () => {
  it("is calm when the merchant closes the pop-up", () => {
    expect(connectErrorMessage({ code: 4001 }).tone).toBe("calm");
    expect(connectErrorMessage({ name: "UserRejectedRequestError" }).tone).toBe("calm");
  });

  it("finds a rejection wrapped in causes, as viem and wagmi wrap it", () => {
    const wrapped = { name: "ConnectorError", cause: { name: "RpcError", cause: { code: 4001 } } };
    expect(connectErrorMessage(wrapped).tone).toBe("calm");
  });

  it("explains a request already open in MetaMask", () => {
    expect(connectErrorMessage({ code: -32002 }).text).toMatch(/already showing a request/);
  });

  it("points to the install page when there's no MetaMask", () => {
    expect(connectErrorMessage({ name: "ProviderNotFoundError" })).toBe(NO_METAMASK);
    expect(NO_METAMASK.installLink).toBe(true);
  });

  it("falls back to a plain retry message", () => {
    expect(connectErrorMessage(new Error("boom"))).toEqual({
      tone: "error",
      text: "MetaMask didn't finish connecting. Try again.",
    });
    expect(connectErrorMessage(undefined).tone).toBe("error");
  });

  it("never echoes the raw error text", () => {
    expect(connectErrorMessage(new Error("secret detail")).text).not.toMatch(/secret/);
  });
});

describe("openShopErrorMessage", () => {
  it.each(["invalid", "expired", "signature", "failed"] as const)("has a message for %s", (code) => {
    const m = openShopErrorMessage(code);
    expect(m.tone).toBe("error");
    expect(m.text.length).toBeGreaterThan(10);
  });
});

import { test as base, expect, type Page, type Route } from "@playwright/test";

/**
 * Playwright's test, with the Next.js dev-tools badge hidden: under `next dev`
 * it floats over the bottom of a phone screen, where Pay and Done sit.
 */
export const test = base.extend({
  page: async ({ page }, provide) => {
    await page.addInitScript(() => {
      const hide = () => {
        const style = document.createElement("style");
        style.textContent = "nextjs-portal{display:none!important}";
        document.head.append(style);
      };
      if (document.head) hide();
      else document.addEventListener("DOMContentLoaded", hide, { once: true });
    });
    await provide(page);
  },
});
export { expect };

/** Waits until React has hydrated the element, so clicks and keys reach its handlers. */
export async function hydrated(page: Page, selector: string) {
  await page.waitForFunction((sel) => {
    const el = document.querySelector(sel);
    return !!el && Object.keys(el).some((k) => k.startsWith("__reactProps"));
  }, selector);
}

/** The sample merchant the pay preview uses (app/dev/pay-preview/page.tsx). */
export const MERCHANT_ID = "1279a95a-e79b-4737-adc0-fa3828ce0b13";
export const PAYMENT_ID = "8e1f0c4a-2b3d-4e5f-8a9b-0c1d2e3f4a5b";
export const HASH =
  "0x8f2c4d1a7e3b9c05f6a2d8e1b4c7f0a3d6e9b2c5f8a1d4e7b0c3f6a9d2e59b1e";
export const EXPLORER = `https://testnet.bscscan.com/tx/${HASH}`;

/** The real pay flow (PayFlow without preview mode) with the sample merchant. */
export const LIVE_PAY = "/dev/pay-preview?state=live";
/** The sample shop's wallet and the test cNGN token (app/dev/pay-preview/page.tsx). */
export const SHOP_WALLET = "0xf3f4a6b1c2d3e4f5a6b7c8d9e0f1a2b3c4d58c96";
export const TOKEN = "0x9538F41EE9f9d5B5A9f3154f355B88f4B1372E89";
export const CUSTOMER = "0x0293dc38fab846f4ba5ff9203df641d4e6dafae9";

export type FakeWalletOptions = {
  /** Wallets to announce (EIP-6963), in order. Default: one Rabby. */
  wallets?: { name: string; rdns: string }[];
  /** The wallet says no: to connecting, or to the transfer. */
  reject?: "connect" | "send";
  /** The chain the wallet starts on, as hex. Default BSC Testnet (0x61). */
  chainId?: string;
};

/**
 * A fake browser wallet, installed before the page loads: it announces itself
 * like Rabby or MetaMask, connects one test account, and "sends" by returning
 * HASH without broadcasting anything. Returns the transactions it was asked to
 * send (kept across page loads).
 */
export async function fakeWallet(page: Page, options: FakeWalletOptions = {}) {
  const wallets = options.wallets ?? [
    { name: "Rabby Wallet", rdns: "io.rabby" },
  ];
  const sent: { to: string; data: string }[] = [];
  await page.exposeFunction(
    "__walletSent",
    (tx: { to: string; data: string }) => {
      sent.push(tx);
    },
  );
  await page.addInitScript(
    ({ wallets, reject, chainId, account, hash }) => {
      // Like a wallet on a first visit: it shares the account only once asked.
      const state = {
        calls: [] as string[],
        sent: [] as unknown[],
        chainId,
        authorized: false,
      };
      (window as unknown as { __wallet: typeof state }).__wallet = state;
      const listeners: Record<string, ((x: unknown) => void)[]> = {};
      const err = (code: number, message: string) =>
        Object.assign(new Error(message), { code });
      const provider = {
        async request({
          method,
          params,
        }: {
          method: string;
          params?: unknown[];
        }) {
          state.calls.push(method);
          switch (method) {
            case "eth_requestAccounts":
              if (reject === "connect")
                throw err(4001, "User rejected the request.");
              state.authorized = true;
              return [account];
            case "eth_accounts":
              return state.authorized ? [account] : [];
            case "eth_chainId":
              return state.chainId;
            case "net_version":
              return String(parseInt(state.chainId, 16));
            case "wallet_switchEthereumChain":
              state.chainId = (params?.[0] as { chainId: string }).chainId;
              (listeners.chainChanged ?? []).forEach((f) => f(state.chainId));
              return null;
            case "wallet_addEthereumChain":
            case "wallet_watchAsset":
              return true;
            case "wallet_requestPermissions":
              state.authorized = true;
              return [{ parentCapability: "eth_accounts" }];
            case "wallet_getPermissions":
              return state.authorized
                ? [{ parentCapability: "eth_accounts" }]
                : [];
            case "eth_estimateGas":
              return "0x10000";
            case "eth_gasPrice":
              return "0x3b9aca00";
            case "eth_sendTransaction":
              if (reject === "send")
                throw err(4001, "User rejected the request.");
              state.sent.push(params?.[0]);
              await (
                window as unknown as {
                  __walletSent: (tx: unknown) => Promise<void>;
                }
              ).__walletSent(params?.[0]);
              return hash;
            default:
              throw err(4200, `unsupported ${method}`);
          }
        },
        on(event: string, fn: (x: unknown) => void) {
          (listeners[event] ??= []).push(fn);
        },
        removeListener() {},
      };
      const announce = () =>
        wallets.forEach((w, i) =>
          window.dispatchEvent(
            new CustomEvent("eip6963:announceProvider", {
              detail: Object.freeze({
                info: {
                  uuid: `fake-${i}`,
                  name: w.name,
                  rdns: w.rdns,
                  icon: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg'/%3E",
                },
                provider,
              }),
            }),
          ),
        );
      window.addEventListener("eip6963:requestProvider", announce);
      announce();
    },
    {
      wallets,
      reject: options.reject,
      chainId: options.chainId ?? "0x61",
      account: CUSTOMER,
      hash: HASH,
    },
  );
  return { sent };
}

/**
 * Answers the page's BSC Testnet reads (the public RPCs in lib/wagmi-pay.ts)
 * in the browser: the customer's test cNGN balance (`eth_call` balanceOf, in
 * 6-decimal units) and tBNB (`eth_getBalance`). Nothing reaches the network.
 */
export async function fakeChain(
  page: Page,
  balances: { cngn: bigint; tbnb: bigint },
) {
  const hex = (n: bigint) => `0x${n.toString(16)}`;
  const word = (n: bigint) => `0x${n.toString(16).padStart(64, "0")}`;
  await page.route(/bnbchain\.org|publicnode\.com/, async (route) => {
    const body = route.request().postDataJSON() as
      { id: number; method: string } | { id: number; method: string }[];
    const answer = ({ id, method }: { id: number; method: string }) => {
      const result =
        method === "eth_chainId"
          ? "0x61"
          : method === "eth_call"
            ? word(balances.cngn)
            : method === "eth_getBalance"
              ? hex(balances.tbnb)
              : method === "eth_blockNumber"
                ? "0x8cf1c37"
                : null;
      return { jsonrpc: "2.0", id, result };
    };
    const json = Array.isArray(body) ? body.map(answer) : answer(body);
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(json),
    });
  });
}

/** How WalletConnect is listed when NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID is set. */
export const WALLETCONNECT = "Wallet app (WalletConnect)";

/**
 * With WalletConnect set up there's always a choice, even with one browser
 * wallet; without it, one wallet connects straight away. Picks `name` if the
 * list shows, and carries on if it doesn't.
 */
export async function pickWalletIfAsked(page: Page, name = "Rabby Wallet") {
  const option = page.getByRole("button", { name, exact: true });
  const asked = await option.waitFor({ timeout: 3000 }).then(
    () => true,
    () => false,
  );
  if (asked) await option.click();
}

/** The wallet buttons in a chooser, minus WalletConnect (which shows only when it's set up). */
export async function listedWallets(page: Page, selector: string) {
  const names = (await page.locator(selector).allInnerTexts()).map((t) =>
    t.trim(),
  );
  if (names.includes(WALLETCONNECT)) expect(names.at(-1)).toBe(WALLETCONNECT);
  return names.filter((n) => n !== WALLETCONNECT);
}

export const WALLET_PAID = {
  paymentId: PAYMENT_ID,
  hash: HASH,
  explorer: EXPLORER,
  blockNumber: "147805431",
  confirmedIn: "3.2s",
};

export type WalletReport = {
  merchantId: string;
  hash: string;
  sentAt?: number;
};

/**
 * Answers every POST /api/pay/wallet in the browser, one answer per request in
 * order (the last one repeats). Returns the request bodies it saw.
 */
export async function mockWalletReport(
  page: Page,
  ...answers: ({ status: number; json: object } | { abort: true })[]
): Promise<WalletReport[]> {
  const seen: WalletReport[] = [];
  await page.route("**/api/pay/wallet", async (route: Route) => {
    seen.push(route.request().postDataJSON() as WalletReport);
    const answer = answers[Math.min(seen.length - 1, answers.length - 1)];
    if ("abort" in answer) return route.abort("connectionreset");
    return route.fulfill({
      status: answer.status,
      contentType: "application/json",
      body: JSON.stringify(answer.json),
    });
  });
  return seen;
}

export type NairaBody = {
  merchantId: string;
  amount: string;
  idempotencyKey: string;
};
type NairaAnswer =
  | { stream: readonly object[] }
  | { status: number; json: object }
  | { abort: true };

/**
 * Answers every POST /api/pay (the naira route) in the browser, one answer per
 * request in order (the last one repeats). Nothing reaches the server, so the
 * demo wallet never sends. Returns the request bodies it saw.
 */
export async function mockNaira(
  page: Page,
  ...answers: NairaAnswer[]
): Promise<NairaBody[]> {
  const seen: NairaBody[] = [];
  await page.route(/\/api\/pay$/, async (route: Route) => {
    seen.push(route.request().postDataJSON() as NairaBody);
    const answer = answers[Math.min(seen.length - 1, answers.length - 1)];
    if ("abort" in answer) return route.abort("connectionreset");
    if ("stream" in answer) {
      return route.fulfill({
        status: 200,
        contentType: "application/x-ndjson",
        body: answer.stream.map((e) => JSON.stringify(e)).join("\n") + "\n",
      });
    }
    return route.fulfill({
      status: answer.status,
      contentType: "application/json",
      body: JSON.stringify(answer.json),
    });
  });
  return seen;
}

export const NAIRA_STREAM = [
  { type: "accepted", paymentId: PAYMENT_ID },
  { type: "sent", paymentId: PAYMENT_ID, hash: HASH, explorer: EXPLORER },
  {
    type: "confirmed",
    paymentId: PAYMENT_ID,
    hash: HASH,
    explorer: EXPLORER,
    blockNumber: "147805431",
    confirmedIn: "3.2s",
  },
] as const;

/** The receipt page the flow lands on is stubbed, so the test never reads a real payment. */
export async function stubReceiptPage(page: Page) {
  await page.route(/\/r\/[0-9a-f-]{36}(\?.*)?$/, (route) =>
    route.fulfill({
      status: 200,
      contentType: "text/html",
      body: "<!doctype html><title>stub</title><h1>Receipt stub</h1>",
    }),
  );
}

/** Taps keypad keys by their label ("1"… "0", "del"). */
export async function tapKeys(page: Page, keys: string) {
  const pad = page.getByRole("group", { name: /keypad/ });
  for (const k of keys)
    await pad.getByRole("button", { name: k, exact: true }).click();
}

export async function expectDemoStrip(page: Page) {
  await expect(page.locator(".demo-strip")).toContainText(
    "Test tokens, no real money",
  );
}

/** The amount screen of the real pay flow, hydrated. */
export async function openPay(page: Page) {
  await page.goto(LIVE_PAY);
  await expect(
    page.getByRole("heading", { name: /Mama T's Kitchen/ }),
  ).toBeVisible();
  await hydrated(page, ".keypad .key");
}

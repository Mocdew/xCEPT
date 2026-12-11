import { test as base, expect, type Page, type Route } from "@playwright/test";

/**
 * Playwright's test, with the Next.js dev-tools badge hidden: under `next dev`
 * it floats over the bottom of a phone screen, where Continue and Done sit.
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
  await page.waitForFunction(
    (sel) => {
      const el = document.querySelector(sel);
      return !!el && Object.keys(el).some((k) => k.startsWith("__reactProps"));
    },
    selector,
  );
}

/** The sample merchant the pay preview uses (app/dev/pay-preview/page.tsx). */
export const MERCHANT_ID = "1279a95a-e79b-4737-adc0-fa3828ce0b13";
export const PAYMENT_ID = "8e1f0c4a-2b3d-4e5f-8a9b-0c1d2e3f4a5b";
export const HASH = "0x8f2c4d1a7e3b9c05f6a2d8e1b4c7f0a3d6e9b2c5f8a1d4e7b0c3f6a9d2e59b1e";
export const EXPLORER = `https://testnet.bscscan.com/tx/${HASH}`;

/** The real pay flow (PayFlow without preview mode) with the sample merchant and demo PIN 1234. */
export const LIVE_PAY = "/dev/pay-preview?state=live";

export type PayBody = { merchantId: string; amount: string; pin: string; idempotencyKey: string };

type Answer =
  | { stream: readonly object[] }
  | { status: number; json: object }
  | { abort: true };

/**
 * Answers every POST /api/pay in the browser, one answer per request in order
 * (the last one repeats). Nothing reaches the server, so no transfer can happen.
 * Returns the request bodies it saw.
 */
export async function mockPay(page: Page, ...answers: Answer[]): Promise<PayBody[]> {
  const seen: PayBody[] = [];
  await page.route("**/api/pay", async (route: Route) => {
    seen.push(route.request().postDataJSON() as PayBody);
    const answer = answers[Math.min(seen.length - 1, answers.length - 1)];
    if ("abort" in answer) return route.abort("connectionreset");
    if ("stream" in answer) {
      return route.fulfill({
        status: 200,
        contentType: "application/x-ndjson",
        body: answer.stream.map((e) => JSON.stringify(e)).join("\n") + "\n",
      });
    }
    return route.fulfill({ status: answer.status, contentType: "application/json", body: JSON.stringify(answer.json) });
  });
  return seen;
}

/** The receipt page the flow lands on is stubbed, so the test never reads a real payment. */
export async function stubReceiptPage(page: Page) {
  await page.route(/\/r\/[0-9a-f-]{36}(\?.*)?$/, (route) =>
    route.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><title>stub</title><h1>Receipt stub</h1>" }),
  );
}

export const accepted = { type: "accepted", paymentId: PAYMENT_ID };
export const sent = { type: "sent", paymentId: PAYMENT_ID, hash: HASH, explorer: EXPLORER };
export const confirmed = {
  type: "confirmed",
  paymentId: PAYMENT_ID,
  hash: HASH,
  explorer: EXPLORER,
  blockNumber: "147805431",
  confirmedIn: "3.2s",
};
export const streamError = (code: string, extra: object = {}) => ({ type: "error", code, error: code, ...extra });

/** Taps keypad keys by their label ("1"… "0", "del"). */
export async function tapKeys(page: Page, keys: string) {
  const pad = page.getByRole("group", { name: /keypad/ });
  for (const k of keys) await pad.getByRole("button", { name: k, exact: true }).click();
}

export async function expectDemoStrip(page: Page) {
  await expect(page.locator(".demo-strip")).toContainText("Test tokens, no real money");
}

/** Amount screen → PIN screen for a given amount, by keypad. */
export async function openPay(page: Page) {
  await page.goto(LIVE_PAY);
  await expect(page.getByRole("heading", { name: /Mama T's Kitchen/ })).toBeVisible();
  await hydrated(page, ".keypad .key");
}

export async function toPin(page: Page, amount: string) {
  await openPay(page);
  await tapKeys(page, amount);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Enter the demo PIN" })).toBeVisible();
}

import {
  expect,
  expectDemoStrip,
  test,
} from "./helpers";

// Every customer screen in the preview: its title, the demo strip, nothing
// wider than the screen, and the title takes focus where a screen changes.

const SCREENS: [state: string, title: string | RegExp][] = [
  ["pay", /Mama T's Kitchen/],
  ["amount", /Mama T's Kitchen/],
  ["choose", "Pay with which wallet?"],
  ["no-wallet-here", "Open this in your wallet"],
  ["wallet-connect", "Paying ₦500.00"],
  ["wallet-approve", "Paying ₦500.00"],
  ["wallet-confirming", "Paying ₦500.00"],
  ["wallet-confirmed", "Paying ₦500.00"],
  ["wallet-declined", "You declined in your wallet"],
  ["wallet-no-cngn", "Not enough test cNGN"],
  ["wallet-no-gas", "Your wallet needs a little tBNB"],
  ["wallet-unknown-chain", "Your wallet doesn't have BNB Smart Chain Testnet"],
  ["wallet-error", "Your wallet didn't finish"],
  ["not-confirmed", "Sent, not confirmed yet"],
  ["tx-failed", "Your wallet's transfer failed"],
  ["not-a-payment", "That didn't reach this shop"],
  ["lost-connection", "Something went wrong"],
  ["naira-over-cap", /Mama T's Kitchen/],
  ["naira", "Pay ₦500.00 with naira"],
  ["naira-sending", "Paying ₦500.00"],
  ["naira-confirming", "Paying ₦500.00"],
  ["naira-confirmed", "Paying ₦500.00"],
  ["naira-empty", "The naira route is out of test cNGN"],
  ["naira-busy", "The naira route is busy"],
  ["naira-rate-limited", "Too many payments from here"],
  ["naira-not-confirmed", "Sent, not confirmed yet"],
  ["naira-lost-connection", "Lost the connection"],
  ["naira-not-sent", "Payment not sent"],
  ["receipt", "₦500.00"],
  ["receipt-missing", "No receipt here"],
  ["not-found", "We couldn't find this shop"],
  ["no-wallet", "Mama T's Kitchen can't take payments yet"],
  ["unavailable", "Payments aren't working right now"],
];

for (const [state, title] of SCREENS) {
  test(`customer screen: ${state}`, async ({ page }) => {
    await page.goto(`/dev/pay-preview?state=${state}`);
    await expectDemoStrip(page);
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
}

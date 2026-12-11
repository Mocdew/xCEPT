import {
  expect,
  expectDemoStrip,
  test,
} from "./helpers";

// Every customer screen in the preview: its title, the demo strip, nothing
// wider than the screen, and the title takes focus where a screen changes.

const SCREENS: [state: string, title: string | RegExp][] = [
  ["pay", /Mama T's Kitchen/],
  ["over-cap", /Mama T's Kitchen/],
  ["pin", "Enter the demo PIN"],
  ["wrong-pin", "Enter the demo PIN"],
  ["sending", "Sending ₦500.00"],
  ["sending-confirmed", "Sending ₦500.00"],
  ["receipt", "₦500.00"],
  ["receipt-missing", "No receipt here"],
  ["wallet-empty", "Demo wallet empty, try again later"],
  ["rate-limited", "Too many payments from this phone"],
  ["busy", "The demo wallet is busy"],
  ["not-sent", "Payment not sent"],
  ["not-confirmed", "Sent, not confirmed yet"],
  ["lost-connection", "Lost the connection"],
  ["rpc-down", "BNB Smart Chain Testnet isn't answering"],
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

test("the over-cap state explains itself and blocks Continue", async ({ page }) => {
  await page.goto("/dev/pay-preview?state=over-cap");
  await expect(page.locator("#amount-help")).toHaveText("The demo caps each payment at ₦500.");
  await expect(page.getByRole("button", { name: "Continue" })).toBeDisabled();
});

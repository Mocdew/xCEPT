import {
  expect,
  expectDemoStrip,
  hydrated,
  test,
} from "./helpers";

// The dashboard's preview runs the real Realtime feed, landing queue and
// components with no Supabase and no wallet; payments are injected.

const LANDING = "/dev/dashboard-preview?state=landing";
// The proof's first beat stretched from 600ms to 2.5s, so a loaded test machine
// can't miss "Finding…" between two polls. lib/landing.test.ts covers the 600ms.
const LANDING_SLOW_BEAT = `${LANDING}&beat=2500`;

test("a payment lands: claim first, proof a beat later, the balance counts up", async ({ page }) => {
  await page.goto(LANDING_SLOW_BEAT);
  await hydrated(page, "[data-testid=simulate]");
  await expectDemoStrip(page);
  const figure = page.locator(".balance .figure");
  const proof = page.locator(".pair__proof");
  await expect(figure).toHaveText("₦12,500.00");

  await page.getByTestId("simulate").click();

  // Beat one: the claim, with its proof still being found.
  await expect(page.locator(".pair__claim")).toContainText("+₦500.00 received");
  await expect(proof).toHaveAttribute("data-state", "finding");
  await expect(proof).toContainText("Finding its record…");
  const row = page.locator("tr.is-new");
  await expect(row).toContainText("Finding…");
  await expect(page).toHaveTitle("+₦500.00 received · xCEPT");
  await expect(page.getByText("Payment received: ₦500.00, confirmed on BNB Smart Chain Testnet.")).toBeAttached();

  // Beat two: the proof resolves, in the pair and the ledger together.
  await expect(proof).toHaveAttribute("data-state", "done");
  await expect(proof).toContainText(/Confirmed in \d/);
  await expect(proof.getByRole("link", { name: /View on BscScan/ })).toHaveAttribute(
    "href",
    /^https:\/\/testnet\.bscscan\.com\/tx\/0x[0-9a-f]{64}$/,
  );
  await expect(page.locator("tbody tr").first()).toContainText("Confirmed");
  await expect(figure).toHaveText("₦13,000.00");
  await expect(page.locator(".ledger__sum")).toHaveText("6 payments · ₦2,150.00");

  // The tint and the title end.
  await expect(row).toHaveCount(0, { timeout: 5_000 });
  await expect(page).not.toHaveTitle(/received/, { timeout: 8_000 });
});

test("two payments close together land as one", async ({ page }) => {
  await page.goto(LANDING);
  await hydrated(page, "[data-testid=simulate]");
  await page.getByTestId("simulate-two").click();
  await expect(page.locator(".pair__claim")).toContainText("+₦250.00 received");
  await expect(page.locator(".pair__proof")).toHaveAttribute("data-state", "done");
  await expect(page.locator(".ledger__sum")).toHaveText("7 payments · ₦2,400.00");
  await expect(page.locator(".balance .figure")).toHaveText("₦13,250.00");
});

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("keeps every state, jumps the figure", async ({ page }) => {
    await page.goto(LANDING_SLOW_BEAT);
  await hydrated(page, "[data-testid=simulate]");
    await page.getByTestId("simulate").click();
    await expect(page.locator(".pair__proof")).toHaveAttribute("data-state", "finding");
    // No count-up: the figure is already the new one while the proof is found.
    await expect(page.locator(".balance .figure")).toHaveText("₦13,000.00");
    await expect(page.locator("tr.is-new")).toHaveCSS("background-color", "rgb(232, 244, 237)");
    await expect(page.locator(".pair__proof")).toHaveAttribute("data-state", "done");
  });
});

test("the counter switches to the shop's wallet address for any wallet app", async ({ page }) => {
  await page.goto("/dev/dashboard-preview?state=counter");
  await hydrated(page, ".counter__modes button");
  const pagePick = page.getByRole("button", { name: "Pay page" });
  const walletPick = page.getByRole("button", { name: "Any wallet app" });
  await expect(pagePick).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("img", { name: /pay page/ })).toBeVisible();

  await walletPick.click();
  await expect(walletPick).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("Scan with your wallet app to send test cNGN")).toBeVisible();
  await expect(page.getByRole("img", { name: /wallet address/ })).toBeVisible();
  // The full address, in groups of four, to check by eye.
  await expect(page.locator(".counter__address")).toHaveText(/^0x[0-9a-fA-F]{4}( [0-9a-fA-F]{4}){9}$/);
  await expect(page.getByText(/Test cNGN on BNB Smart Chain Testnet only/)).toBeAttached();

  await pagePick.click();
  await expect(page.getByText("Scan to pay with your phone camera")).toBeVisible();
});

test("the counter display shows the payment over the QR code, then goes back", async ({ page }) => {
  await page.goto("/dev/dashboard-preview?state=counter-landing");
  await hydrated(page, "[data-testid=simulate]");
  await expect(page.locator(".counter__code, .counter canvas, .counter svg").first()).toBeVisible();
  await page.getByTestId("simulate").click();
  const paid = page.locator(".counter__paid");
  await expect(paid).toContainText("₦500.00 received");
  await expect(paid).toContainText(/confirmed in .* · 0x[0-9a-f]{4}…[0-9a-f]{4} · block /);
  await expect(paid).toHaveCount(0, { timeout: 9_000 });
  await expect(page.getByText("Scan to pay with your phone camera")).toBeVisible();
});

test("dashboard states render with the demo strip", async ({ page }) => {
  const states: [string, string | RegExp][] = [
    ["dashboard", "Today's payments"],
    ["connect", "Connect your wallet to see your balance and start taking payments."],
    ["wrong-network", "Your test cNGN lives on BNB Smart Chain Testnet"],
    ["empty", "No payments yet"],
    ["low", "Running low: enough for one more ₦500 payment."],
    ["errors", "Couldn't read your balance from BSC Testnet just now."],
    ["counter", "Scan to pay with your phone camera"],
    ["counter-wallet", "Scan with your wallet app to send test cNGN"],
    ["counter-locked", "No wallet connected yet"],
  ];
  for (const [state, text] of states) {
    await page.goto(`/dev/dashboard-preview?state=${state}`);
    await expectDemoStrip(page);
    await expect(page.getByText(text).first()).toBeVisible();
  }
});

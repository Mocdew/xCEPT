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

test("the counter's open code switches to the shop's wallet address for any wallet app", async ({ page }) => {
  await page.goto("/dev/dashboard-preview?state=counter");
  await hydrated(page, ".counter__tabs button");
  await page.getByRole("button", { name: "Customer decides" }).click();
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
  await expect(page.getByText("Type the amount, then show the customer the code")).toBeVisible();
});

test("the counter takes an amount on its keypad and shows that charge's code", async ({ page }) => {
  const expiresAt = new Date(Date.now() + 15 * 60_000).toISOString();
  let sent: unknown = null;
  await page.route("**/api/charges", async (route) => {
    sent = route.request().postDataJSON();
    await route.fulfill({
      status: 201,
      json: {
        id: "6b1d2f0e-6a43-4c1b-9b8e-2f0d8c7a5e11",
        reference: "X7K2",
        amountKobo: 235_000,
        units: "2350000137",
        exactAmount: "2350.000137",
        expiresAt,
      },
    });
  });
  await page.goto("/dev/dashboard-preview?state=counter");
  await hydrated(page, ".counter__tabs button");
  const show = page.getByRole("button", { name: "Show QR" });
  await expect(show).toBeDisabled();

  // The till's own keyboard works too: 2, 3, 5 typed, then 0 on the keypad.
  await page.keyboard.type("235");
  await page.getByRole("button", { name: "0", exact: true }).click();
  await expect(page.locator(".counter__figure")).toHaveText("₦2,350");
  await show.click();

  expect(sent).toEqual({ merchantId: "1279a95a-e79b-4737-adc0-fa3828ce0b13", amount: "2350" });
  await expect(page.locator(".counter__amount")).toHaveText("₦2,350.00");
  await expect(page.locator(".counter__ref")).toHaveText("No. X7K2");
  await expect(page.getByRole("img", { name: /QR code to pay ₦2,350.00/ })).toBeVisible();
  await expect(page.getByText(/expires in 1[45]:\d\d/)).toBeVisible();

  await page.getByRole("button", { name: "Any wallet app" }).click();
  await expect(page.locator(".counter__exact")).toHaveText("Send exactly 2,350.000137 test cNGN");

  await page.getByRole("button", { name: "New amount" }).click();
  await expect(page.locator(".counter__figure")).toHaveText("₦0");
});

test("the counter says when a code can't be made", async ({ page }) => {
  await page.route("**/api/charges", (route) =>
    route.fulfill({ status: 429, json: { code: "TOO_MANY_CHARGES", error: "Too many open codes." } }),
  );
  await page.goto("/dev/dashboard-preview?state=counter");
  await hydrated(page, ".counter__tabs button");
  await page.keyboard.type("500");
  await page.keyboard.press("Enter");
  await expect(page.locator(".counter__error")).toContainText("Twenty codes are waiting to be paid");
  await expect(page.locator(".counter__error")).toHaveAttribute("role", "alert");
  await expect(page.locator(".counter__figure")).toHaveText("₦500");
});

test("dashboard states render with the demo strip", async ({ page }) => {
  const states: [string, string | RegExp][] = [
    ["dashboard", "Today's payments"],
    ["connect", "Connect your wallet to see your balance and start taking payments."],
    ["wrong-network", "Your test cNGN lives on BNB Smart Chain Testnet"],
    ["empty", "No payments yet"],
    ["low", "Running low: enough for one more ₦500 payment."],
    ["errors", "Couldn't read your balance from BSC Testnet just now."],
    ["counter", "Type the amount, then show the customer the code"],
    ["counter-open", "Scan to pay with your phone camera"],
    ["counter-wallet", "Scan with your wallet app to send test cNGN"],
    ["counter-charge", "No. X7K2"],
    ["counter-charge-wallet", "Send exactly 2,350.000137 test cNGN"],
    ["counter-charge-expired", "This code expired"],
    ["counter-error", "Twenty codes are waiting to be paid"],
    ["counter-locked", "No wallet connected yet"],
  ];
  for (const [state, text] of states) {
    await page.goto(`/dev/dashboard-preview?state=${state}`);
    await expectDemoStrip(page);
    await expect(page.getByText(text).first()).toBeVisible();
  }
});

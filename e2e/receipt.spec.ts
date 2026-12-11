import {
  EXPLORER,
  MERCHANT_ID,
  expect,
  expectDemoStrip,
  hydrated,
  test,
} from "./helpers";

test("the receipt: claim, proof rows, BscScan, copy and Done", async ({ page, context, browserName }, info) => {
  await page.goto("/dev/pay-preview?state=receipt");
  await hydrated(page, ".iconbtn--sm");
  await expectDemoStrip(page);

  const amount = page.getByRole("heading", { level: 1, name: "₦500.00" });
  await expect(amount).toBeFocused();
  await expect(page.locator(".receipt__to")).toHaveText("paid to Mama T's Kitchen");

  const proof = page.locator(".receipt__proof");
  await expect(proof.locator("dt")).toHaveText(["Payment", "Time", "Confirmed", "Block", "Network", "Transaction"]);
  await expect(proof.locator("dd")).toHaveText([
    "No. 0459",
    "11 Dec 2026, 2:43 PM",
    "in 3.2s",
    "147,805,431",
    "BNB Smart Chain Testnet",
    "0x8f2c…9b1e",
  ]);

  const scan = page.getByRole("link", { name: "View on BscScan (opens in a new tab)" });
  await expect(scan).toHaveAttribute("href", EXPLORER);
  await expect(scan).toHaveAttribute("target", "_blank");
  await expect(scan).toHaveAttribute("rel", /noopener/);

  if (browserName === "chromium" && info.project.name === "desktop") {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.getByRole("button", { name: "Copy the transaction hash" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Copied." })).toBeAttached();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(EXPLORER.split("/tx/")[1]);
  }

  await expect(page.getByRole("link", { name: "Done" })).toHaveAttribute("href", `/pay/${MERCHANT_ID}`);
});

test("a receipt link that isn't a payment", async ({ page }) => {
  // Not a UUID, so the page answers without asking the database.
  const res = await page.goto("/r/not-a-payment");
  expect(res?.status()).toBe(200);
  await expectDemoStrip(page);
  await expect(page.getByRole("heading", { level: 1, name: "No receipt here" })).toBeVisible();
  await expect(page.getByText("A receipt appears here once a payment is confirmed")).toBeVisible();
});

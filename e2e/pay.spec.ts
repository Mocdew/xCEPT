import {
  EXPLORER,
  MERCHANT_ID,
  PAYMENT_ID,
  accepted,
  confirmed,
  expect,
  expectDemoStrip,
  mockPay,
  openPay,
  sent,
  streamError,
  stubReceiptPage,
  tapKeys,
  test,
  toPin,
} from "./helpers";

test.describe("amount", () => {
  test("keypad, chips and the ₦500 cap", async ({ page }) => {
    await openPay(page);
    await expectDemoStrip(page);
    const figure = page.locator("#amount-figure");
    const help = page.locator("#amount-help");
    const next = page.getByRole("button", { name: "Continue" });

    await expect(figure).toHaveText("₦0");
    await expect(help).toHaveText("Up to ₦500 in this demo");
    await expect(next).toBeDisabled();

    await tapKeys(page, "250");
    await expect(figure).toHaveText("₦250");
    await expect(next).toBeEnabled();

    await tapKeys(page, "0");
    await expect(figure).toHaveText("₦2,500");
    await expect(help).toHaveText("The demo caps each payment at ₦500.");
    await expect(page.locator(".amount")).toHaveAttribute("data-error", "true");
    await expect(next).toBeDisabled();

    await page.getByRole("button", { name: "Delete last digit" }).click();
    await expect(figure).toHaveText("₦250");

    const chip = page.getByRole("button", { name: "₦500", exact: true });
    await chip.click();
    await expect(chip).toHaveAttribute("aria-pressed", "true");
    await expect(figure).toHaveText("₦500");
    await expect(next).toBeEnabled();
  });

  test("works from a keyboard: digits, Backspace, Enter, Escape", async ({ page }) => {
    await openPay(page);
    await page.keyboard.type("1200");
    await expect(page.locator("#amount-figure")).toHaveText("₦1,200");
    await page.keyboard.press("Backspace");
    await page.keyboard.press("Backspace");
    await expect(page.locator("#amount-figure")).toHaveText("₦12");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { name: "Enter the demo PIN" })).toBeFocused();
    await expect(page.locator(".pin__summary")).toHaveText("₦12.00 to Mama T's Kitchen");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("heading", { name: /Mama T's Kitchen/ })).toBeFocused();
  });

  test("a leading zero is ignored", async ({ page }) => {
    await openPay(page);
    await tapKeys(page, "05");
    await expect(page.locator("#amount-figure")).toHaveText("₦5");
  });
});

test.describe("PIN and sending", () => {
  test("the happy path: PIN, three steps, then the receipt", async ({ page }) => {
    const bodies = await mockPay(page, { stream: [accepted, sent, confirmed] });
    await stubReceiptPage(page);
    await toPin(page, "100");
    await expect(page.locator(".pin__demo")).toContainText("Demo PIN 1 2 3 4");
    await expect(page.locator(".pin__demo")).toContainText("Never type your real bank PIN here.");

    await tapKeys(page, "12");
    await expect(page.locator(".pin__dots .is-filled")).toHaveCount(2);
    await expect(page.getByText("2 of 4 digits entered.")).toBeAttached();
    await tapKeys(page, "34");

    await expect(page.locator(".steps__proof")).toHaveText("0x8f2c…9b1e · block 147,805,431 · 3.2s");
    await expect(page.getByRole("heading", { name: "Sending ₦100.00" })).toBeVisible();
    await expect(page.locator(".steps--send li")).toHaveText([
      "Demo PIN checked",
      "Sending test cNGN from the demo wallet",
      /^Confirmed on BNB Smart Chain Testnet/,
    ]);
    await expect(page.locator(".steps--send li[data-status=done]")).toHaveCount(3);
    await page.waitForURL(`**/r/${PAYMENT_ID}`);

    expect(bodies).toHaveLength(1);
    expect(bodies[0]).toMatchObject({ merchantId: MERCHANT_ID, amount: "100", pin: "1234" });
    expect(bodies[0].idempotencyKey).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  test("the PIN can be typed on a keyboard", async ({ page }) => {
    const bodies = await mockPay(page, { stream: [accepted, sent, confirmed] });
    await stubReceiptPage(page);
    await toPin(page, "50");
    await page.keyboard.type("1234");
    await page.waitForURL(`**/r/${PAYMENT_ID}`);
    expect(bodies[0]).toMatchObject({ amount: "50", pin: "1234" });
  });

  test("wrong PIN: says so, clears the dots and keeps the same payment key", async ({ page }) => {
    const bodies = await mockPay(
      page,
      { status: 403, json: { code: "WRONG_PIN", error: "That's not the demo PIN" } },
      { stream: [accepted, sent, confirmed] },
    );
    await stubReceiptPage(page);
    await toPin(page, "500");
    await tapKeys(page, "9999");
    await expect(page.getByRole("status").filter({ hasText: "That's not the demo PIN. Use 1 2 3 4." })).toBeVisible();
    await expect(page.locator(".pin__dots")).toHaveAttribute("data-error", "true");
    await expect(page.locator(".pin__dots .is-filled")).toHaveCount(0);

    await tapKeys(page, "1234");
    await page.waitForURL(`**/r/${PAYMENT_ID}`);
    expect(bodies).toHaveLength(2);
    expect(bodies[1].idempotencyKey).toBe(bodies[0].idempotencyKey);
  });

  test("the back button returns to the amount and a new attempt gets a new key", async ({ page }) => {
    const bodies = await mockPay(page, { status: 403, json: { code: "WRONG_PIN", error: "x" } });
    await toPin(page, "100");
    await tapKeys(page, "0000");
    await expect(page.locator(".pin__dots")).toHaveAttribute("data-error", "true");
    await page.getByRole("button", { name: "Back to the amount" }).click();
    await page.getByRole("button", { name: "Continue" }).click();
    await tapKeys(page, "0000");
    await expect.poll(() => bodies.length).toBe(2);
    expect(bodies[1].idempotencyKey).not.toBe(bodies[0].idempotencyKey);
  });
});

test.describe("error states", () => {
  const cases = [
    {
      name: "demo wallet empty",
      answer: { status: 503, json: { code: "DEMO_WALLET_EMPTY", error: "Demo wallet empty" } },
      title: "Demo wallet empty, try again later",
      text: "The demo wallet is topped up from the cNGN faucet between demos.",
    },
    {
      name: "rate limited",
      answer: { status: 429, json: { code: "RATE_LIMITED", error: "x" } },
      title: "Too many payments from this phone",
      text: "Wait a minute, then try again.",
    },
    {
      name: "demo wallet busy",
      answer: { status: 503, json: { code: "BUSY", error: "x" } },
      title: "The demo wallet is busy",
      text: "Another payment was sending.",
    },
    {
      name: "RPC down",
      answer: { stream: [accepted, streamError("CHAIN_UNAVAILABLE", { paymentId: "x" })] },
      title: "BNB Smart Chain Testnet isn't answering",
      text: "Nothing was sent, and your PIN wasn't stored.",
    },
    {
      name: "transaction failed",
      answer: { stream: [accepted, sent, streamError("TX_FAILED", { paymentId: "x", hash: "0xabc", explorer: EXPLORER })] },
      title: "Payment not sent",
      text: "Nothing was sent",
    },
    {
      name: "unknown merchant",
      answer: { status: 404, json: { code: "UNKNOWN_MERCHANT", error: "x" } },
      title: "We couldn't find this shop",
      text: "Ask the shop to show their QR code again",
    },
    {
      name: "merchant with no wallet",
      answer: { status: 409, json: { code: "NO_WALLET", error: "x" } },
      title: "Mama T's Kitchen can't take payments yet",
      text: "The shop hasn't connected its wallet.",
    },
    {
      name: "server misconfigured",
      answer: { status: 500, json: { code: "MISCONFIGURED", error: "x" } },
      title: "Payment not sent",
      text: "Nothing was sent",
    },
  ] as const;

  for (const c of cases) {
    test(c.name, async ({ page }) => {
      await mockPay(page, c.answer);
      await toPin(page, "100");
      await tapKeys(page, "1234");
      const title = page.getByRole("heading", { level: 1, name: c.title });
      await expect(title).toBeVisible();
      await expect(title).toBeFocused();
      await expect(page.locator(".fail__text")).toContainText(c.text);
      await expectDemoStrip(page);
    });
  }

  test("sent but not confirmed: never says nothing was sent, and checks again with the same key", async ({ page }) => {
    const bodies = await mockPay(
      page,
      { stream: [accepted, sent, streamError("NOT_CONFIRMED", { paymentId: PAYMENT_ID, hash: confirmed.hash, explorer: EXPLORER })] },
      { stream: [accepted, sent, confirmed] },
    );
    await stubReceiptPage(page);
    await toPin(page, "100");
    await tapKeys(page, "1234");
    await expect(page.getByRole("heading", { name: "Sent, not confirmed yet" })).toBeVisible();
    await expect(page.locator(".fail__text")).not.toContainText("Nothing was sent");
    await expect(page.getByRole("link", { name: /View on BscScan/ })).toHaveAttribute("href", EXPLORER);
    await page.getByRole("button", { name: "Check again" }).click();
    await tapKeys(page, "1234");
    await page.waitForURL(`**/r/${PAYMENT_ID}`);
    expect(bodies[1].idempotencyKey).toBe(bodies[0].idempotencyKey);
  });

  test("lost connection offers to check again", async ({ page }) => {
    await mockPay(page, { abort: true });
    await toPin(page, "100");
    await tapKeys(page, "1234");
    await expect(page.getByRole("heading", { name: "Lost the connection" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Check again" })).toBeVisible();
    await page.getByRole("button", { name: "Back to the amount" }).click();
    await expect(page.locator("#amount-figure")).toHaveText("₦100");
  });

  test("demo wallet empty: back to the amount", async ({ page }) => {
    await mockPay(page, { status: 503, json: { code: "DEMO_WALLET_EMPTY", error: "x" } });
    await toPin(page, "500");
    await tapKeys(page, "1234");
    await page.getByRole("button", { name: "Back to the amount" }).click();
    await expect(page.getByRole("button", { name: "Continue" })).toBeEnabled();
  });
});

test.describe("touch", () => {
  test("customer controls answer a touch 44px tall", async ({ page }, info) => {
    test.skip(info.project.name !== "phone", "phone only");
    await openPay(page);
    // A point 4px outside a 34px chip still lands on the chip (its hit area is 44px).
    const chip = page.getByRole("button", { name: "₦100", exact: true });
    const box = (await chip.boundingBox())!;
    expect(box.height).toBeLessThan(44);
    await page.mouse.click(box.x + box.width / 2, box.y - 4);
    await expect(chip).toHaveAttribute("aria-pressed", "true");

    for (const key of await page.locator(".keypad .key:not(.key--blank)").all()) {
      const b = (await key.boundingBox())!;
      expect(b.height).toBeGreaterThanOrEqual(44);
      expect(b.width).toBeGreaterThanOrEqual(44);
    }
    const cont = (await page.getByRole("button", { name: "Continue" }).boundingBox())!;
    expect(cont.height).toBeGreaterThanOrEqual(44);
  });
});

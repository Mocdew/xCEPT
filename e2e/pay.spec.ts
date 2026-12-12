import { encodeFunctionData, parseAbi } from "viem";

import {
  EXPLORER,
  HASH,
  MERCHANT_ID,
  PAYMENT_ID,
  SHOP_WALLET,
  TOKEN,
  WALLET_PAID,
  expect,
  expectDemoStrip,
  fakeChain,
  fakeWallet,
  hydrated,
  listedWallets,
  mockNaira,
  mockWalletReport,
  NAIRA_STREAM,
  openPay,
  pickWalletIfAsked,
  stubReceiptPage,
  tapKeys,
  test,
} from "./helpers";

// The customer pays from their own wallet. Every wallet, chain read and
// POST /api/pay/wallet here is faked in the browser: nothing is ever sent.

const CNGN = (naira: number) => BigInt(naira) * BigInt(1_000_000);
const TBNB = BigInt("10000000000000000"); // 0.01
const transferData = (naira: number) =>
  encodeFunctionData({
    abi: parseAbi([
      "function transfer(address to, uint256 amount) returns (bool)",
    ]),
    functionName: "transfer",
    args: [SHOP_WALLET, CNGN(naira)],
  });

test.describe("amount", () => {
  test("keypad and chips; any amount the wallet can pay", async ({ page }) => {
    await openPay(page);
    await expectDemoStrip(page);
    const figure = page.locator("#amount-figure");
    const pay = page.getByRole("button", { name: "Pay from my wallet" });

    await expect(figure).toHaveText("₦0");
    await expect(page.locator("#amount-help")).toHaveText(
      "Sent from your wallet, straight to Mama T's Kitchen",
    );
    await expect(pay).toBeDisabled();

    await tapKeys(page, "2500");
    await expect(figure).toHaveText("₦2,500");
    await expect(pay).toBeEnabled();

    await page.getByRole("button", { name: "Delete last digit" }).click();
    await expect(figure).toHaveText("₦250");

    const chip = page.getByRole("button", { name: "₦500", exact: true });
    await chip.click();
    await expect(chip).toHaveAttribute("aria-pressed", "true");
    await expect(figure).toHaveText("₦500");
  });

  test("a leading zero is ignored", async ({ page }) => {
    await openPay(page);
    await tapKeys(page, "05");
    await expect(page.locator("#amount-figure")).toHaveText("₦5");
  });
});

test.describe("paying from a wallet", () => {
  test("the happy path: connect, approve, confirmed, then the receipt", async ({
    page,
  }) => {
    const wallet = await fakeWallet(page);
    await fakeChain(page, { cngn: CNGN(1000), tbnb: TBNB });
    const reports = await mockWalletReport(page, {
      status: 200,
      json: WALLET_PAID,
    });
    await stubReceiptPage(page);

    await openPay(page);
    await tapKeys(page, "100");
    await page.getByRole("button", { name: "Pay from my wallet" }).click();
    await pickWalletIfAsked(page);

    await expect(
      page.getByRole("heading", { name: "Paying ₦100.00" }),
    ).toBeVisible();
    await expect(page.locator(".steps--send li")).toHaveText([
      "Connect your wallet",
      /^Approve ₦100\.00 in your wallet/,
      /^Confirmed on BNB Smart Chain Testnet/,
    ]);
    await expect(page.locator(".steps__proof")).toHaveText(
      "0x8f2c…9b1e · block 147,805,431 · 3.2s",
    );
    await page.waitForURL(`**/r/${PAYMENT_ID}`);

    // The wallet was asked for exactly one cNGN transfer of ₦100 to the shop.
    expect(wallet.sent).toHaveLength(1);
    expect(wallet.sent[0].to.toLowerCase()).toBe(TOKEN.toLowerCase());
    expect(wallet.sent[0].data).toBe(transferData(100));
    expect(reports).toHaveLength(1);
    expect(reports[0]).toMatchObject({ merchantId: MERCHANT_ID, hash: HASH });
    expect(typeof reports[0].sentAt).toBe("number");
  });

  test("Enter on the amount starts paying", async ({ page }) => {
    await fakeWallet(page);
    await fakeChain(page, { cngn: CNGN(1000), tbnb: TBNB });
    await mockWalletReport(page, { status: 200, json: WALLET_PAID });
    await stubReceiptPage(page);
    await openPay(page);
    await page.keyboard.type("12");
    await page.keyboard.press("Enter");
    await pickWalletIfAsked(page);
    await page.waitForURL(`**/r/${PAYMENT_ID}`);
  });

  test("switches the wallet to BSC Testnet first", async ({ page }) => {
    await fakeWallet(page, { chainId: "0x1" });
    await fakeChain(page, { cngn: CNGN(1000), tbnb: TBNB });
    await mockWalletReport(page, { status: 200, json: WALLET_PAID });
    await stubReceiptPage(page);
    await openPay(page);
    await tapKeys(page, "50");
    await page.getByRole("button", { name: "Pay from my wallet" }).click();
    await pickWalletIfAsked(page);
    await page.waitForURL(`**/r/${PAYMENT_ID}`);
  });

  test("with two wallets, asks which, Rabby first", async ({ page }) => {
    await fakeWallet(page, {
      wallets: [
        { name: "MetaMask", rdns: "io.metamask" },
        { name: "Rabby Wallet", rdns: "io.rabby" },
      ],
    });
    await fakeChain(page, { cngn: CNGN(1000), tbnb: TBNB });
    await mockWalletReport(page, { status: 200, json: WALLET_PAID });
    await stubReceiptPage(page);
    await openPay(page);
    await tapKeys(page, "200");
    await page.getByRole("button", { name: "Pay from my wallet" }).click();

    await expect(
      page.getByRole("heading", { name: "Pay with which wallet?" }),
    ).toBeVisible();
    await expect(page.locator(".wallet-list__item").first()).toHaveText(
      "Rabby Wallet",
    );
    expect(await listedWallets(page, ".wallet-list__item")).toEqual([
      "Rabby Wallet",
      "MetaMask",
    ]);
    await page.getByRole("button", { name: "Rabby Wallet" }).click();
    await page.waitForURL(`**/r/${PAYMENT_ID}`);
  });

  test("declined in the wallet: nothing sent, and back to the amount", async ({
    page,
  }) => {
    await fakeWallet(page, { reject: "send" });
    await fakeChain(page, { cngn: CNGN(1000), tbnb: TBNB });
    const reports = await mockWalletReport(page, {
      status: 200,
      json: WALLET_PAID,
    });
    await openPay(page);
    await tapKeys(page, "100");
    await page.getByRole("button", { name: "Pay from my wallet" }).click();
    await pickWalletIfAsked(page);

    await expect(
      page.getByRole("heading", { name: "You declined in your wallet" }),
    ).toBeVisible();
    await expect(page.getByText("Nothing was sent.")).toBeVisible();
    await page.getByRole("button", { name: "Back to the amount" }).click();
    await expect(page.locator("#amount-figure")).toHaveText("₦100");
    expect(reports).toHaveLength(0);
  });

  test("not enough test cNGN: says how much the wallet has, sends nothing", async ({
    page,
  }) => {
    const wallet = await fakeWallet(page);
    await fakeChain(page, { cngn: CNGN(120), tbnb: TBNB });
    await openPay(page);
    await tapKeys(page, "500");
    await page.getByRole("button", { name: "Pay from my wallet" }).click();
    await pickWalletIfAsked(page);

    await expect(
      page.getByRole("heading", { name: "Not enough test cNGN" }),
    ).toBeVisible();
    await expect(
      page.getByText(/Your wallet has ₦120\.00 in test cNGN/),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: /Get test cNGN/ }),
    ).toHaveAttribute("href", "https://cngn.co/faucet");
    expect(wallet.sent).toHaveLength(0);
  });

  test("no tBNB for the fee: points to the faucet", async ({ page }) => {
    await fakeWallet(page);
    await fakeChain(page, { cngn: CNGN(1000), tbnb: BigInt(0) });
    await openPay(page);
    await tapKeys(page, "100");
    await page.getByRole("button", { name: "Pay from my wallet" }).click();
    await pickWalletIfAsked(page);
    await expect(
      page.getByRole("heading", { name: "Your wallet needs a little tBNB" }),
    ).toBeVisible();
  });

  test("sent but not confirmed: never says nothing was sent, and Check again re-checks the same hash", async ({
    page,
  }) => {
    const wallet = await fakeWallet(page);
    await fakeChain(page, { cngn: CNGN(1000), tbnb: TBNB });
    const reports = await mockWalletReport(
      page,
      {
        status: 504,
        json: {
          code: "NOT_CONFIRMED",
          error: "x",
          hash: HASH,
          explorer: EXPLORER,
        },
      },
      { status: 200, json: WALLET_PAID },
    );
    await stubReceiptPage(page);
    await openPay(page);
    await tapKeys(page, "100");
    await page.getByRole("button", { name: "Pay from my wallet" }).click();
    await pickWalletIfAsked(page);

    await expect(
      page.getByRole("heading", { name: "Sent, not confirmed yet" }),
    ).toBeVisible();
    await expect(page.getByText("Nothing was sent")).toHaveCount(0);
    await expect(
      page.getByRole("link", { name: /View on BscScan/ }),
    ).toHaveAttribute("href", EXPLORER);
    await page.getByRole("button", { name: "Check again" }).click();
    await page.waitForURL(`**/r/${PAYMENT_ID}`);

    expect(reports).toHaveLength(2);
    expect(reports[1].hash).toBe(reports[0].hash);
    expect(wallet.sent).toHaveLength(1);
  });

  test("no wallet in this browser: WalletConnect, or a way to open the page in a wallet app", async ({
    page,
  }) => {
    await openPay(page);
    await tapKeys(page, "100");
    await page.getByRole("button", { name: "Pay from my wallet" }).click();
    // WalletConnect's window: a QR code on a computer, a list of wallet apps on a phone.
    const walletConnect = page
      .getByText("Scan this QR Code with your phone")
      .or(page.getByRole("searchbox", { name: "Search wallet" }));
    const help = page.getByRole("heading", {
      name: "Open this in your wallet",
    });
    await expect(walletConnect.or(help)).toBeVisible();
    if (await help.isVisible()) {
      await expect(
        page.getByRole("button", { name: "Open in MetaMask" }),
      ).toBeVisible();
      await expect(
        page.getByRole("button", { name: "Copy link" }),
      ).toBeVisible();
    }
  });
});

test.describe("paying with naira (simulated)", () => {
  test("simulated transfer, three steps, then the receipt; no PIN", async ({
    page,
  }) => {
    const bodies = await mockNaira(page, { stream: NAIRA_STREAM });
    await stubReceiptPage(page);
    await openPay(page);
    await tapKeys(page, "200");
    await page.getByRole("button", { name: "Pay with naira" }).click();

    await expect(
      page.getByRole("heading", { name: "Pay ₦200.00 with naira" }),
    ).toBeVisible();
    await expect(
      page.getByText("Simulated bank transfer · no real money moves"),
    ).toBeVisible();
    await expect(page.locator(".naira__rows dd").nth(2)).toHaveText(
      /^XCP-[0-9A-F]{6}$/,
    );
    await page.getByRole("button", { name: "I've paid (simulated)" }).click();

    await expect(page.locator(".steps--send li")).toHaveText([
      "Naira received (simulated)",
      "Sending ₦200.00 in test cNGN to Mama T's Kitchen",
      /^Confirmed on BNB Smart Chain Testnet/,
    ]);
    await page.waitForURL(`**/r/${PAYMENT_ID}`);
    expect(bodies).toHaveLength(1);
    expect(bodies[0]).toMatchObject({ merchantId: MERCHANT_ID, amount: "200" });
    expect(bodies[0]).not.toHaveProperty("pin");
    expect(bodies[0].idempotencyKey).toMatch(/^[0-9a-f-]{36}$/);
  });

  test("over the naira cap: the button is off and says why", async ({
    page,
  }) => {
    await openPay(page);
    await tapKeys(page, "600");
    await expect(
      page.getByRole("button", { name: "Pay with naira" }),
    ).toBeDisabled();
    await expect(page.locator("#naira-note")).toHaveText(
      "Naira is up to ₦500 in this demo. Pay from your wallet for more.",
    );
    await expect(
      page.getByRole("button", { name: "Pay from my wallet" }),
    ).toBeEnabled();
  });

  test("sent but not confirmed: Check again re-sends the same key, never a new payment", async ({
    page,
  }) => {
    const bodies = await mockNaira(
      page,
      {
        stream: [
          NAIRA_STREAM[0],
          NAIRA_STREAM[1],
          {
            type: "error",
            code: "NOT_CONFIRMED",
            error: "x",
            paymentId: PAYMENT_ID,
            hash: HASH,
            explorer: EXPLORER,
          },
        ],
      },
      {
        status: 200,
        json: { paymentId: PAYMENT_ID, hash: HASH, explorer: EXPLORER },
      },
    );
    await stubReceiptPage(page);
    await openPay(page);
    await tapKeys(page, "100");
    await page.getByRole("button", { name: "Pay with naira" }).click();
    await page.getByRole("button", { name: "I've paid (simulated)" }).click();

    await expect(
      page.getByRole("heading", { name: "Sent, not confirmed yet" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Check again" }).click();
    await page.waitForURL(`**/r/${PAYMENT_ID}`);
    expect(bodies).toHaveLength(2);
    expect(bodies[1].idempotencyKey).toBe(bodies[0].idempotencyKey);
  });

  test("the naira route is out of test cNGN: says so, nothing sent", async ({
    page,
  }) => {
    await mockNaira(page, {
      status: 503,
      json: { code: "NAIRA_ROUTE_EMPTY", error: "x" },
    });
    await openPay(page);
    await tapKeys(page, "100");
    await page.getByRole("button", { name: "Pay with naira" }).click();
    await page.getByRole("button", { name: "I've paid (simulated)" }).click();
    await expect(
      page.getByRole("heading", {
        name: "The naira route is out of test cNGN",
      }),
    ).toBeVisible();
    await expect(page.getByText("Nothing was sent.")).toBeVisible();
  });

  test("busy: Try again starts a fresh payment", async ({ page }) => {
    const bodies = await mockNaira(
      page,
      {
        stream: [
          NAIRA_STREAM[0],
          { type: "error", code: "BUSY", error: "x", paymentId: PAYMENT_ID },
        ],
      },
      { stream: NAIRA_STREAM },
    );
    await stubReceiptPage(page);
    await openPay(page);
    await tapKeys(page, "100");
    await page.getByRole("button", { name: "Pay with naira" }).click();
    await page.getByRole("button", { name: "I've paid (simulated)" }).click();
    await expect(
      page.getByRole("heading", { name: "The naira route is busy" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Try again" }).click();
    await page.getByRole("button", { name: "I've paid (simulated)" }).click();
    await page.waitForURL(`**/r/${PAYMENT_ID}`);
    expect(bodies[1].idempotencyKey).not.toBe(bodies[0].idempotencyKey);
  });
});

test.describe("a counter code (the shop set the amount)", () => {
  const CHARGE_LIVE = "/dev/pay-preview?state=charge-live";
  const CHARGE_ID = "0c9e7d1a-3b2f-4e6d-8a1c-5f4e3d2c1b0a";
  const chargeState = (payable: boolean, status: string) => ({
    id: CHARGE_ID,
    merchantId: MERCHANT_ID,
    reference: "H3PD",
    status,
    payable,
    paymentId: null,
  });

  async function openCharge(page: import("@playwright/test").Page) {
    await page.goto(CHARGE_LIVE);
    await expect(page.getByRole("heading", { name: /Mama T's Kitchen/ })).toBeVisible();
    await hydrated(page, ".pay .btn--primary");
  }

  test("the amount is locked, with the code's number; the keypad is gone", async ({ page }) => {
    await openCharge(page);
    await expect(page.locator(".amount__figure")).toHaveText("₦350");
    await expect(page.locator(".amount__ref")).toHaveText("No. H3PD");
    await expect(page.getByText("Amount set by Mama T's Kitchen")).toBeVisible();
    await expect(page.locator(".keypad")).toHaveCount(0);
    await expect(page.locator(".chips")).toHaveCount(0);
    // Typing changes nothing.
    await page.keyboard.type("9");
    await expect(page.locator(".amount__figure")).toHaveText("₦350");
  });

  test("from a wallet: sends the code's exact units and names the code", async ({ page }) => {
    const wallet = await fakeWallet(page);
    await fakeChain(page, { cngn: CNGN(1000), tbnb: TBNB });
    await page.route(`**/api/charges/${CHARGE_ID}`, (route) => route.fulfill({ json: chargeState(true, "open") }));
    const reports = await mockWalletReport(page, { status: 200, json: { ...WALLET_PAID, reference: "H3PD" } });
    await stubReceiptPage(page);

    await openCharge(page);
    await page.getByRole("button", { name: "Pay from my wallet" }).click();
    await pickWalletIfAsked(page);
    await page.waitForURL(`**/r/${PAYMENT_ID}`);

    expect(wallet.sent).toHaveLength(1);
    expect(wallet.sent[0].data).toBe(
      encodeFunctionData({
        abi: parseAbi(["function transfer(address to, uint256 amount) returns (bool)"]),
        functionName: "transfer",
        args: [SHOP_WALLET, BigInt(350_004_211)],
      }),
    );
    expect(reports[0]).toMatchObject({ merchantId: MERCHANT_ID, hash: HASH, chargeId: CHARGE_ID });
  });

  test("already paid while the page was open: stops before the wallet sends", async ({ page }) => {
    const wallet = await fakeWallet(page);
    await fakeChain(page, { cngn: CNGN(1000), tbnb: TBNB });
    await page.route(`**/api/charges/${CHARGE_ID}`, (route) => route.fulfill({ json: chargeState(false, "paid") }));
    await openCharge(page);
    await page.getByRole("button", { name: "Pay from my wallet" }).click();
    await pickWalletIfAsked(page);
    await expect(page.getByRole("heading", { name: "This code is already paid" })).toBeVisible();
    await expect(page.getByText(/^Nothing was sent/)).toBeVisible();
    expect(wallet.sent).toHaveLength(0);
  });

  test("with naira: the transfer card names the code, and the charge goes to the server", async ({ page }) => {
    const bodies = await mockNaira(page, { stream: NAIRA_STREAM });
    await stubReceiptPage(page);
    await openCharge(page);
    await page.getByRole("button", { name: "Pay with naira" }).click();
    await expect(page.locator(".naira__rows")).toContainText("No. H3PD");
    await page.getByRole("button", { name: "I've paid (simulated)" }).click();
    await page.waitForURL(`**/r/${PAYMENT_ID}`);
    expect(bodies[0]).toMatchObject({ merchantId: MERCHANT_ID, amount: "350", chargeId: CHARGE_ID });
  });

  test("an expired code says so, and nothing was sent", async ({ page }) => {
    await page.goto("/dev/pay-preview?state=charge-expired");
    await expect(page.getByRole("heading", { name: "This code expired" })).toBeVisible();
    await expectDemoStrip(page);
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

    for (const key of await page
      .locator(".keypad .key:not(.key--blank)")
      .all()) {
      const b = (await key.boundingBox())!;
      expect(b.height).toBeGreaterThanOrEqual(44);
      expect(b.width).toBeGreaterThanOrEqual(44);
    }
    const pay = (await page
      .getByRole("button", { name: "Pay from my wallet" })
      .boundingBox())!;
    expect(pay.height).toBeGreaterThanOrEqual(44);
  });
});

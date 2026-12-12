import {
  expect,
  fakeWallet,
  listedWallets,
  pickWalletIfAsked,
  test,
} from "./helpers";

// The shop's sign-in takes any browser wallet. These stop at the shop form:
// signing in would create a shop in the database.

test("with Rabby and MetaMask installed, asks which, Rabby first", async ({
  page,
}) => {
  await fakeWallet(page, {
    wallets: [
      { name: "MetaMask", rdns: "io.metamask" },
      { name: "Rabby Wallet", rdns: "io.rabby" },
    ],
  });
  await page.goto("/dashboard");
  await expect(
    page.getByRole("heading", { name: "Your wallet is your login" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Connect wallet" }).click();

  const choices = page.getByRole("group", { name: "Which wallet?" });
  await expect(choices.getByRole("button").first()).toHaveText("Rabby Wallet");
  expect(await listedWallets(page, ".wallet-list__item")).toEqual([
    "Rabby Wallet",
    "MetaMask",
  ]);
  await choices.getByRole("button", { name: "Rabby Wallet" }).click();

  await expect(
    page.getByRole("heading", { name: "Set up your shop" }),
  ).toBeVisible();
  await expect(
    page.getByText("Rabby Wallet asks you to sign a message."),
  ).toBeVisible();
});

test("Cancel closes the wallet list", async ({ page }) => {
  await fakeWallet(page, {
    wallets: [
      { name: "Rabby Wallet", rdns: "io.rabby" },
      { name: "Coinbase Wallet", rdns: "com.coinbase.wallet" },
    ],
  });
  await page.goto("/dashboard");
  await page.getByRole("button", { name: "Connect wallet" }).click();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(
    page.getByRole("button", { name: "Connect wallet" }),
  ).toBeVisible();
});

test("with one wallet, connects it and switches it to BSC Testnet", async ({
  page,
}) => {
  await fakeWallet(page, { chainId: "0x1" });
  await page.goto("/dashboard");
  await page.getByRole("button", { name: "Connect wallet" }).click();
  await pickWalletIfAsked(page);
  await expect(
    page.getByRole("heading", { name: "Set up your shop" }),
  ).toBeVisible();
  await expect(page.locator(".wallet-chip")).toContainText(
    "0x0293…Fae9 · BSC Testnet",
  );
});

test("no browser wallet: WalletConnect's QR, or a link to Rabby", async ({
  page,
}) => {
  await page.goto("/dashboard");
  await page.getByRole("button", { name: "Connect wallet" }).click();
  // WalletConnect's window: a QR code on a computer, a list of wallet apps on a phone.
  const walletConnect = page
    .getByText("Scan this QR Code with your phone")
    .or(page.getByRole("searchbox", { name: "Search wallet" }));
  const none = page.getByText("There's no wallet in this browser.");
  await expect(walletConnect.or(none)).toBeVisible();
  if (await none.isVisible()) {
    await expect(page.getByRole("link", { name: /Get Rabby/ })).toHaveAttribute(
      "href",
      "https://rabby.io/",
    );
  }
});

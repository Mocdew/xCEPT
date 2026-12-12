import { expect, fakeWallet, test } from "./helpers";

// The shop's sign-in takes any browser wallet. These stop at the shop form:
// signing in would create a shop in the database.

test("with Rabby and MetaMask installed, asks which, Rabby first", async ({ page }) => {
  await fakeWallet(page, {
    wallets: [
      { name: "MetaMask", rdns: "io.metamask" },
      { name: "Rabby Wallet", rdns: "io.rabby" },
    ],
  });
  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { name: "Your wallet is your login" })).toBeVisible();
  await page.getByRole("button", { name: "Connect wallet" }).click();

  const choices = page.getByRole("group", { name: "Which wallet?" });
  await expect(choices.getByRole("button")).toHaveText(["Rabby Wallet", "MetaMask"]);
  await choices.getByRole("button", { name: "Rabby Wallet" }).click();

  await expect(page.getByRole("heading", { name: "Set up your shop" })).toBeVisible();
  await expect(page.getByText("Rabby Wallet asks you to sign a message.")).toBeVisible();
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
  await expect(page.getByRole("button", { name: "Connect wallet" })).toBeVisible();
});

test("with one wallet, connects it straight away and switches it to BSC Testnet", async ({ page }) => {
  await fakeWallet(page, { chainId: "0x1" });
  await page.goto("/dashboard");
  await page.getByRole("button", { name: "Connect wallet" }).click();
  await expect(page.getByRole("heading", { name: "Set up your shop" })).toBeVisible();
  await expect(page.locator(".wallet-chip")).toContainText("0x0293…Fae9 · BSC Testnet");
});

test("no wallet: says so and links to Rabby", async ({ page }) => {
  await page.goto("/dashboard");
  await page.getByRole("button", { name: "Connect wallet" }).click();
  await expect(page.getByText("There's no wallet in this browser.")).toBeVisible();
  await expect(page.getByRole("link", { name: /Get Rabby/ })).toHaveAttribute("href", "https://rabby.io/");
});

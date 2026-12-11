import { expect, expectDemoStrip, hydrated, test } from "./helpers";

// Signed out, and nothing is ever submitted: every check here happens in the
// browser, so no account is created in Supabase. The server side of sign-up
// (metadata, confirmation on or off, Supabase's errors) is in app/signup/actions.test.ts.

test("the sign-up page", async ({ page }) => {
  const res = await page.goto("/signup");
  expect(res?.status()).toBe(200);
  await expectDemoStrip(page);
  await expect(page).toHaveTitle("Open your shop · xCEPT");
  await expect(page.getByRole("heading", { level: 1, name: "Open your shop" })).toBeVisible();
  await expect(page.getByText("Test tokens only, no real money.")).toBeVisible();

  const name = page.getByLabel("Shop name");
  await expect(name).toHaveAccessibleDescription("Customers see it when they scan your QR code.");
  await expect(page.getByLabel("Area (optional)")).toHaveAttribute("autocomplete", "address-level2");
  await expect(page.getByLabel("Email")).toHaveAttribute("type", "email");
  const password = page.getByLabel("Password");
  await expect(password).toHaveAttribute("autocomplete", "new-password");
  await expect(password).toHaveAccessibleDescription("At least 8 characters.");
  await expect(page.getByRole("button", { name: "Open my shop" })).toBeEnabled();
  await expect(page.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/login");
});

test("checks each field in the browser, top to bottom, before sending anything", async ({ page }) => {
  let posted = 0;
  page.on("request", (r) => {
    if (r.method() === "POST") posted++;
  });
  await page.goto("/signup");
  await hydrated(page, "form");
  const submit = page.getByRole("button", { name: "Open my shop" });
  const name = page.getByLabel("Shop name");
  const email = page.getByLabel("Email");
  const password = page.getByLabel("Password");

  await submit.click();
  await expect(page.getByText("Enter your shop's name.")).toBeVisible();
  await expect(name).toHaveAttribute("aria-invalid", "true");
  await expect(name).toBeFocused();

  await name.fill("Mama T's Kitchen");
  await submit.click();
  await expect(page.getByText("Enter your email.")).toBeVisible();
  await expect(email).toBeFocused();

  await email.fill("ade@shop");
  await submit.click();
  await expect(page.getByText("Enter an email like name@yourshop.ng.")).toBeVisible();

  await email.fill("ade@shop.ng");
  await password.fill("short");
  await submit.click();
  await expect(page.getByText("Use at least 8 characters.")).toBeVisible();
  await expect(password).toBeFocused();
  await expect(password).toHaveAccessibleDescription("Use at least 8 characters.");
  await expect(page.getByText("At least 8 characters.", { exact: true })).toHaveCount(0);

  // Typing clears the error.
  await password.fill("shorter1");
  await expect(page.getByText("Use at least 8 characters.")).toHaveCount(0);
  await expect(password).toHaveAccessibleDescription("At least 8 characters.");
  expect(posted).toBe(0);
});

test("sign-in and sign-up link to each other", async ({ page }) => {
  await page.goto("/login");
  await hydrated(page, "form");
  await page.getByRole("link", { name: "Open a shop" }).click();
  await expect(page).toHaveURL(/\/signup$/);
  await page.getByRole("link", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/login$/);
});

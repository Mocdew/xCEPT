import {
  expect,
  expectDemoStrip,
  hydrated,
  test,
} from "./helpers";

// Every test here runs signed out, in a fresh browser context. Nothing signs in.

test("the sign-in page", async ({ page }) => {
  const res = await page.goto("/login");
  expect(res?.status()).toBe(200);
  await expectDemoStrip(page);
  await expect(page).toHaveTitle(/xCEPT/);
  await expect(page.getByRole("heading", { level: 1, name: "Sign in to your shop" })).toBeVisible();
  await expect(page.getByLabel("Email")).toHaveAttribute("type", "email");
  await expect(page.getByLabel("Email")).toHaveAttribute("autocomplete", "email");
  await expect(page.getByLabel("Password")).toHaveAttribute("type", "password");
  await expect(page.getByLabel("Password")).toHaveAttribute("autocomplete", "current-password");
  await expect(page.getByRole("button", { name: "Sign in" })).toBeEnabled();
  await expect(page.locator(".login__proof")).toContainText("+₦500.00 received");
  await expect(page.getByRole("link", { name: "Open a shop" })).toHaveAttribute("href", "/signup");
});

test("checks the form in the browser before asking anyone", async ({ page }) => {
  let posted = 0;
  page.on("request", (r) => {
    if (r.method() === "POST") posted++;
  });
  await page.goto("/login");
  await hydrated(page, "form");
  const email = page.getByLabel("Email");
  const password = page.getByLabel("Password");
  const submit = page.getByRole("button", { name: "Sign in" });

  await submit.click();
  await expect(page.getByText("Enter your email.")).toBeVisible();
  await expect(email).toHaveAttribute("aria-invalid", "true");
  await expect(email).toBeFocused();

  await email.fill("not-an-email");
  await submit.click();
  await expect(page.getByText("Enter an email like name@yourshop.ng.")).toBeVisible();

  await email.fill("shop@example.ng");
  await submit.click();
  await expect(password).toHaveAttribute("aria-invalid", "true");
  await expect(password).toBeFocused();
  expect(posted).toBe(0);
});

test("can be used from the keyboard alone", async ({ page }, info) => {
  test.skip(info.project.name === "phone", "no hardware keyboard on the phone profile");
  await page.goto("/login");
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("Email")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("Password")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Sign in" })).toBeFocused();
  const outline = await page
    .getByRole("button", { name: "Sign in" })
    .evaluate((el) => getComputedStyle(el).outlineStyle);
  expect(outline).not.toBe("none");
});

test("a confirmation link that couldn't sign in explains itself", async ({ page }) => {
  // No code: the callback can't make a session, so it sends the visitor to sign in.
  await page.goto("/auth/callback");
  await expect(page).toHaveURL(/\/login\?confirm=failed$/);
  await expect(page.getByRole("status").filter({ hasText: "Your email is confirmed" })).toBeVisible();

  await page.goto("/auth/callback?error=access_denied&error_code=otp_expired");
  await expect(page).toHaveURL(/\/login\?confirm=expired$/);
  await expect(page.getByText("That confirmation link has run out.")).toBeVisible();
});

for (const path of ["/dashboard", "/dashboard/counter", "/"]) {
  test(`signed out, ${path} goes to /login`, async ({ page }) => {
    await page.goto(path);
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole("heading", { name: "Sign in to your shop" })).toBeVisible();
  });
}

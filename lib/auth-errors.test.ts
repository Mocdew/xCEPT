import { describe, expect, it } from "vitest";

import { describeSignInError, describeSignUpError, validateSignIn, validateSignUp } from "./auth-errors";

describe("describeSignInError", () => {
  it("explains a wrong password on the password field", () => {
    expect(describeSignInError({ code: "invalid_credentials", status: 400, name: "AuthApiError" })).toEqual({
      field: "password",
      message: "That email and password don't match. Check both and try again.",
    });
  });

  it("explains an unconfirmed email on the email field", () => {
    expect(describeSignInError({ code: "email_not_confirmed", status: 400 }).field).toBe("email");
  });

  it("explains rate limits", () => {
    expect(describeSignInError({ code: "over_request_rate_limit", status: 429 }).message).toMatch(
      /Too many attempts/,
    );
    expect(describeSignInError({ status: 429 }).message).toMatch(/Too many attempts/);
  });

  it("explains a network failure", () => {
    expect(describeSignInError({ name: "AuthRetryableFetchError", status: 0 }).message).toMatch(
      /Couldn't reach/,
    );
  });

  it("falls back to a general message", () => {
    expect(describeSignInError({ code: "unexpected_failure", status: 500 })).toEqual({
      field: "form",
      message: "Sign-in didn't work. Try again in a moment.",
    });
  });
});

describe("validateSignIn", () => {
  it("asks for an email first", () => {
    expect(validateSignIn("", "")?.field).toBe("email");
  });
  it("checks the email's shape", () => {
    expect(validateSignIn("ade@shop", "pw")?.message).toBe("Enter an email like name@yourshop.ng.");
  });
  it("asks for the password", () => {
    expect(validateSignIn("ade@shop.ng", "")).toEqual({ field: "password", message: "Enter your password." });
  });
  it("passes a complete form", () => {
    expect(validateSignIn("ade@shop.ng", "secret")).toBeNull();
  });
});

describe("validateSignUp", () => {
  const ok = { name: "Mama T's Kitchen", area: "", email: "ade@shop.ng", password: "12345678" };

  it("accepts a shop with no area", () => {
    expect(validateSignUp(ok)).toBeNull();
  });

  it.each([
    [{ name: "" }, "name", "Enter your shop's name."],
    [{ name: "x".repeat(81) }, "name", "Keep the name to 80 characters."],
    [{ area: "x".repeat(81) }, "area", "Keep the area to 80 characters."],
    [{ email: "" }, "email", "Enter your email."],
    [{ email: "ade@shop" }, "email", "Enter an email like name@yourshop.ng."],
    [{ password: "" }, "password", "Choose a password."],
    [{ password: "1234567" }, "password", "Use at least 8 characters."],
  ])("refuses %o", (change, field, message) => {
    expect(validateSignUp({ ...ok, ...change })).toEqual({ field, message });
  });
});

describe("describeSignUpError", () => {
  it.each([
    ["user_already_exists", "email"],
    ["email_exists", "email"],
    ["weak_password", "password"],
    ["email_address_invalid", "email"],
    ["signup_disabled", "form"],
    ["over_email_send_rate_limit", "form"],
  ])("%s → the %s field", (code, field) => {
    expect(describeSignUpError({ code, status: 422 }).field).toBe(field);
  });

  it("says when the service can't be reached", () => {
    expect(describeSignUpError({ name: "AuthRetryableFetchError" }).message).toMatch(/Couldn't reach/);
  });
});

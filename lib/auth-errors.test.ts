import { describe, expect, it } from "vitest";

import { describeSignInError, validateSignIn } from "./auth-errors";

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

import { describe, expect, it } from "vitest";

import { authRedirect, isProtectedPath } from "./auth-routes";

describe("authRedirect", () => {
  it.each(["/dashboard", "/dashboard/", "/dashboard/settings"])(
    "sends signed-out visitors from %s to /login",
    (path) => expect(authRedirect(path, false)).toBe("/login"),
  );

  it.each(["/", "/login", "/pay/abc", "/dashboards"])("lets signed-out visitors open %s", (path) =>
    expect(authRedirect(path, false)).toBeNull(),
  );

  it.each(["/login", "/signup"])("sends signed-in merchants from %s to /dashboard", (path) => {
    expect(authRedirect(path, true)).toBe("/dashboard");
  });

  it.each(["/signup", "/auth/callback"])("lets signed-out visitors open %s", (path) => {
    expect(authRedirect(path, false)).toBeNull();
  });

  it.each(["/", "/dashboard", "/pay/abc"])("lets signed-in merchants open %s", (path) =>
    expect(authRedirect(path, true)).toBeNull(),
  );

  it("does not treat look-alike paths as protected", () => {
    expect(isProtectedPath("/dashboardx")).toBe(false);
  });
});

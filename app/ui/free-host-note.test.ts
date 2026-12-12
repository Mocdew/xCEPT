import { describe, expect, it } from "vitest";

import { onFreeHost } from "./free-host-note";

describe("onFreeHost", () => {
  it("is true on a vercel.app address, in any letter case", () => {
    expect(onFreeHost("xcept-eight.vercel.app")).toBe(true);
    expect(onFreeHost("XCEPT-git-main-team.VERCEL.app")).toBe(true);
  });

  it("is false on localhost and on a domain of its own", () => {
    expect(onFreeHost("localhost")).toBe(false);
    expect(onFreeHost("xcept.ng")).toBe(false);
    expect(onFreeHost("notvercel.app")).toBe(false);
  });
});

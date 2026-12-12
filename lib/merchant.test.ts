import { beforeEach, describe, expect, it, vi } from "vitest";

import type { AdminClient } from "@/lib/supabase/admin";

import { ownerIdForWallet, walletEmail } from "./wallet-login";

vi.mock("server-only", () => ({}));

const { openShopForWallet, ShopError } = await import("./merchant");

const WALLET = "0x52908400098527886E0F7030069857D2E4169EE7";

let createResult: { error: { code?: string; status?: number } | null };
let upsertResult: { data: unknown; error: { code: string } | null };
const createUser = vi.fn(async () => createResult);
const single = vi.fn(async () => upsertResult);
const select = vi.fn(() => ({ single }));
const upsert = vi.fn(() => ({ select }));
const from = vi.fn(() => ({ upsert }));
const admin = { auth: { admin: { createUser } }, from } as unknown as AdminClient;

describe("openShopForWallet", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    createResult = { error: null };
    upsertResult = { data: { id: "m-1", name: "Mama T's Kitchen", area: null }, error: null };
  });

  it("makes the wallet's account, then writes the shop on its row", async () => {
    await expect(openShopForWallet(admin, WALLET, { name: "Mama T's Kitchen", area: null })).resolves.toEqual({
      id: "m-1",
      name: "Mama T's Kitchen",
      area: null,
      walletAddress: WALLET,
    });
    const owner = ownerIdForWallet(WALLET);
    expect(createUser).toHaveBeenCalledWith(
      expect.objectContaining({ id: owner, email: walletEmail(WALLET), email_confirm: true }),
    );
    expect(from).toHaveBeenCalledWith("merchants");
    expect(upsert).toHaveBeenCalledWith(
      { owner, name: "Mama T's Kitchen", area: null, wallet_address: WALLET },
      { onConflict: "owner" },
    );
  });

  it("carries on when the wallet signed in before", async () => {
    createResult = { error: { code: "email_exists", status: 422 } };
    await expect(openShopForWallet(admin, WALLET, { name: "New name", area: "Ikeja" })).resolves.toMatchObject({
      id: "m-1",
    });
    expect(upsert).toHaveBeenCalled();
  });

  it("throws when the account can't be made", async () => {
    createResult = { error: { code: "unexpected_failure", status: 500 } };
    await expect(openShopForWallet(admin, WALLET, { name: "Shop", area: null })).rejects.toBeInstanceOf(ShopError);
    expect(upsert).not.toHaveBeenCalled();
  });

  it("throws when the row can't be written, naming only the code", async () => {
    upsertResult = { data: null, error: { code: "PGRST301" } };
    await expect(openShopForWallet(admin, WALLET, { name: "Shop", area: null })).rejects.toThrow(
      "Could not open the shop (save): PGRST301",
    );
  });
});

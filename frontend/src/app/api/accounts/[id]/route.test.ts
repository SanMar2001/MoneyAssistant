import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DELETE, PATCH } from "./route";

const session = vi.hoisted(() => ({ getSessionToken: vi.fn() }));
const api = vi.hoisted(() => ({
  updateAccount: vi.fn(),
  deleteAccount: vi.fn(),
}));

vi.mock("@/lib/auth/session", () => session);
vi.mock("@/lib/api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/client")>();
  return {
    ...actual,
    updateAccount: api.updateAccount,
    deleteAccount: api.deleteAccount,
  };
});

const ORIGIN = "http://localhost:3000";
const ACCOUNT_ID = "11111111-1111-1111-1111-111111111111";
const account = {
  id: ACCOUNT_ID,
  name: "Bank",
  is_default: false,
  opening_balance: "-25.56",
  balance: "74.44",
};

function accountRequest(
  method: "PATCH" | "DELETE",
  body?: unknown,
  id: string = ACCOUNT_ID,
) {
  return new Request(`${ORIGIN}/api/accounts/${id}`, {
    method,
    headers: { "Content-Type": "application/json", Origin: ORIGIN },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

const context = { params: Promise.resolve({ id: ACCOUNT_ID }) };

describe("PATCH /api/accounts/[id]", () => {
  beforeEach(() => {
    session.getSessionToken.mockReset().mockResolvedValue("session-token");
    api.updateAccount.mockReset();
  });

  afterEach(() => vi.unstubAllGlobals());

  it("rejects a missing Origin", async () => {
    const request = new Request(`${ORIGIN}/api/accounts/${ACCOUNT_ID}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Bank" }),
    });

    const response = await PATCH(request, context);

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toEqual({ error: "forbidden_origin" });
    expect(api.updateAccount).not.toHaveBeenCalled();
  });

  it("treats a malformed id as not found without calling the backend", async () => {
    const response = await PATCH(
      accountRequest("PATCH", { name: "Bank" }, "not-a-uuid"),
      { params: Promise.resolve({ id: "not-a-uuid" }) },
    );

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({ error: "not_found" });
    expect(api.updateAccount).not.toHaveBeenCalled();
  });

  it("validates update bodies locally, including explicit nulls", async () => {
    for (const body of [
      {},
      { name: "  " },
      { name: null },
      { opening_balance: null },
      { opening_balance: 12.5 },
      { opening_balance: "1.234" },
      { opening_balance: "1000000000000.00" },
    ]) {
      const response = await PATCH(accountRequest("PATCH", body), context);
      expect(response.status).toBe(422);
      await expect(response.json()).resolves.toEqual({
        error: "invalid_account",
      });
    }
    expect(session.getSessionToken).not.toHaveBeenCalled();
    expect(api.updateAccount).not.toHaveBeenCalled();
  });

  it("returns 401 without a session cookie", async () => {
    session.getSessionToken.mockResolvedValue(null);

    const response = await PATCH(accountRequest("PATCH", { name: "Bank" }), context);

    expect(response.status).toBe(401);
    expect(api.updateAccount).not.toHaveBeenCalled();
  });

  it("updates name and opening balance with trimmed exact strings", async () => {
    api.updateAccount.mockResolvedValue(account);

    const response = await PATCH(
      accountRequest("PATCH", {
        name: "  Savings  ",
        opening_balance: " -25.56 ",
      }),
      context,
    );

    expect(response.status).toBe(200);
    expect(api.updateAccount).toHaveBeenCalledWith("session-token", ACCOUNT_ID, {
      name: "Savings",
      opening_balance: "-25.56",
    });
    await expect(response.json()).resolves.toEqual({ account });
  });

  it("translates duplicate, not found, validation, auth and upstream failures", async () => {
    const { ApiError } = await import("@/lib/api/client");
    const cases = [
      { error: new ApiError("http", 409, "conflict"), status: 409, code: "duplicate_account" },
      { error: new ApiError("http", 404, "not found"), status: 404, code: "not_found" },
      { error: new ApiError("http", 422, "bad"), status: 422, code: "invalid_account" },
      { error: new ApiError("unauthorized", 401, "no"), status: 401, code: "unauthorized" },
      { error: new ApiError("forbidden", 403, "no"), status: 403, code: "forbidden" },
      { error: new ApiError("timeout", null, "slow"), status: 504, code: "upstream_timeout" },
      { error: new ApiError("network", null, "down"), status: 502, code: "upstream_unavailable" },
    ];
    for (const { error, status, code } of cases) {
      api.updateAccount.mockRejectedValue(error);
      const response = await PATCH(accountRequest("PATCH", { name: "Bank" }), context);
      expect(response.status).toBe(status);
      await expect(response.json()).resolves.toEqual({ error: code });
    }
  });
});

describe("DELETE /api/accounts/[id]", () => {
  beforeEach(() => {
    session.getSessionToken.mockReset().mockResolvedValue("session-token");
    api.deleteAccount.mockReset();
  });

  it("rejects a missing Origin", async () => {
    const request = new Request(`${ORIGIN}/api/accounts/${ACCOUNT_ID}`, {
      method: "DELETE",
    });

    const response = await DELETE(request, context);

    expect(response.status).toBe(403);
    expect(api.deleteAccount).not.toHaveBeenCalled();
  });

  it("returns 401 without a session cookie", async () => {
    session.getSessionToken.mockResolvedValue(null);

    const response = await DELETE(accountRequest("DELETE"), context);

    expect(response.status).toBe(401);
    expect(api.deleteAccount).not.toHaveBeenCalled();
  });

  it("treats a malformed id as not found without calling the backend", async () => {
    const response = await DELETE(
      accountRequest("DELETE", undefined, "not-a-uuid"),
      { params: Promise.resolve({ id: "not-a-uuid" }) },
    );

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({ error: "not_found" });
    expect(api.deleteAccount).not.toHaveBeenCalled();
  });

  it("deletes the account and hides the token", async () => {
    api.deleteAccount.mockResolvedValue(undefined);

    const response = await DELETE(accountRequest("DELETE"), context);

    expect(response.status).toBe(204);
    expect(api.deleteAccount).toHaveBeenCalledWith("session-token", ACCOUNT_ID);
    expect(await response.text()).not.toContain("session-token");
  });

  it("distinguishes the default-account 409 from the in-use 409", async () => {
    const { ApiError } = await import("@/lib/api/client");
    api.deleteAccount.mockRejectedValueOnce(
      new ApiError(
        "http",
        409,
        "conflict",
        "Default account cannot be deleted",
      ),
    );
    const defaultResponse = await DELETE(accountRequest("DELETE"), context);
    expect(defaultResponse.status).toBe(409);
    await expect(defaultResponse.json()).resolves.toEqual({
      error: "default_account",
    });

    api.deleteAccount.mockRejectedValueOnce(
      new ApiError(
        "http",
        409,
        "conflict",
        "Account has movements and cannot be deleted",
      ),
    );
    const inUseResponse = await DELETE(accountRequest("DELETE"), context);
    expect(inUseResponse.status).toBe(409);
    await expect(inUseResponse.json()).resolves.toEqual({
      error: "account_in_use",
    });
  });

  it("translates not found, auth and upstream failures", async () => {
    const { ApiError } = await import("@/lib/api/client");
    const cases = [
      { error: new ApiError("http", 404, "no"), status: 404, code: "not_found" },
      { error: new ApiError("http", 422, "bad"), status: 422, code: "invalid_account" },
      { error: new ApiError("forbidden", 403, "no"), status: 403, code: "forbidden" },
      { error: new ApiError("timeout", null, "slow"), status: 504, code: "upstream_timeout" },
      { error: new ApiError("network", null, "down"), status: 502, code: "upstream_unavailable" },
    ];
    for (const { error, status, code } of cases) {
      api.deleteAccount.mockRejectedValue(error);
      const response = await DELETE(accountRequest("DELETE"), context);
      expect(response.status).toBe(status);
      await expect(response.json()).resolves.toEqual({ error: code });
    }
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DELETE, PATCH } from "./route";

const session = vi.hoisted(() => ({ getSessionToken: vi.fn() }));
const api = vi.hoisted(() => ({
  updateBudget: vi.fn(),
  deleteBudget: vi.fn(),
}));

vi.mock("@/lib/auth/session", () => session);
vi.mock("@/lib/api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/client")>();
  return {
    ...actual,
    updateBudget: api.updateBudget,
    deleteBudget: api.deleteBudget,
  };
});

const ORIGIN = "http://localhost:3000";
const BUDGET_ID = "11111111-1111-1111-1111-111111111111";
const budget = {
  id: BUDGET_ID,
  category_id: "22222222-2222-2222-2222-222222222222",
  period: "2026-12",
  amount: "100.00",
  spent: "25.50",
  remaining: "74.50",
  currency: "COP",
};

function budgetRequest(
  method: "PATCH" | "DELETE",
  body?: unknown,
  id: string = BUDGET_ID,
  origin: string | null = ORIGIN,
) {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (origin) {
    headers.Origin = origin;
  }
  return new Request(`${ORIGIN}/api/budgets/${id}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

const context = { params: Promise.resolve({ id: BUDGET_ID }) };

describe("PATCH /api/budgets/[id]", () => {
  beforeEach(() => {
    session.getSessionToken.mockReset().mockResolvedValue("session-token");
    api.updateBudget.mockReset();
  });

  afterEach(() => vi.unstubAllGlobals());

  it("rejects a missing or mismatched Origin", async () => {
    for (const origin of [null, "http://evil.test"]) {
      const response = await PATCH(
        budgetRequest("PATCH", { amount: "120.00" }, BUDGET_ID, origin),
        context,
      );
      expect(response.status).toBe(403);
    }
    expect(api.updateBudget).not.toHaveBeenCalled();
  });

  it("treats a malformed id as not found without calling the backend", async () => {
    const response = await PATCH(budgetRequest("PATCH", { amount: "1.00" }, "bad"), {
      params: Promise.resolve({ id: "bad" }),
    });
    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({ error: "not_found" });
    expect(api.updateBudget).not.toHaveBeenCalled();
  });

  it("validates update bodies including explicit nulls and empty patches", async () => {
    for (const body of [
      {},
      { category_id: null },
      { period: null },
      { period: "2026-99" },
      { amount: null },
      { amount: "0" },
      { amount: "-1" },
      { amount: "1.234" },
      { amount: 10 },
    ]) {
      const response = await PATCH(budgetRequest("PATCH", body), context);
      expect(response.status).toBe(422);
      await expect(response.json()).resolves.toEqual({
        error: "invalid_budget",
      });
    }
    expect(session.getSessionToken).not.toHaveBeenCalled();
    expect(api.updateBudget).not.toHaveBeenCalled();
  });

  it("returns 401 without a session cookie", async () => {
    session.getSessionToken.mockResolvedValue(null);
    const response = await PATCH(
      budgetRequest("PATCH", { amount: "120.00" }),
      context,
    );
    expect(response.status).toBe(401);
    expect(api.updateBudget).not.toHaveBeenCalled();
  });

  it("updates a budget with trimmed exact strings", async () => {
    api.updateBudget.mockResolvedValue({ ...budget, amount: "120.00" });
    const response = await PATCH(
      budgetRequest(
        "PATCH",
        { period: " 2026-12 ", amount: " 120.00 " },
        BUDGET_ID,
      ),
      context,
    );
    expect(response.status).toBe(200);
    expect(api.updateBudget).toHaveBeenCalledWith("session-token", BUDGET_ID, {
      period: "2026-12",
      amount: "120.00",
    });
    await expect(response.json()).resolves.toEqual({
      budget: { ...budget, amount: "120.00" },
    });
  });

  it("translates conflicts, missing rows, validation, auth and upstream failures", async () => {
    const { ApiError } = await import("@/lib/api/client");
    const cases = [
      { error: new ApiError("http", 409, "conflict"), status: 409, code: "duplicate_budget" },
      { error: new ApiError("http", 404, "missing"), status: 404, code: "not_found" },
      { error: new ApiError("http", 422, "bad"), status: 422, code: "invalid_budget" },
      { error: new ApiError("unauthorized", 401, "no"), status: 401, code: "unauthorized" },
      { error: new ApiError("forbidden", 403, "no"), status: 403, code: "forbidden" },
      { error: new ApiError("timeout", null, "slow"), status: 504, code: "upstream_timeout" },
      { error: new ApiError("network", null, "down"), status: 502, code: "upstream_unavailable" },
    ];
    for (const { error, status, code } of cases) {
      api.updateBudget.mockRejectedValue(error);
      const response = await PATCH(
        budgetRequest("PATCH", { amount: "120.00" }),
        context,
      );
      expect(response.status).toBe(status);
      await expect(response.json()).resolves.toEqual({ error: code });
    }
  });
});

describe("DELETE /api/budgets/[id]", () => {
  beforeEach(() => {
    session.getSessionToken.mockReset().mockResolvedValue("session-token");
    api.deleteBudget.mockReset();
  });

  it("rejects a missing Origin", async () => {
    const response = await DELETE(budgetRequest("DELETE", undefined, BUDGET_ID, null), context);
    expect(response.status).toBe(403);
    expect(api.deleteBudget).not.toHaveBeenCalled();
  });

  it("returns 401 without a session cookie", async () => {
    session.getSessionToken.mockResolvedValue(null);
    const response = await DELETE(budgetRequest("DELETE"), context);
    expect(response.status).toBe(401);
    expect(api.deleteBudget).not.toHaveBeenCalled();
  });

  it("treats a malformed id as not found without calling the backend", async () => {
    const response = await DELETE(budgetRequest("DELETE", undefined, "bad"), {
      params: Promise.resolve({ id: "bad" }),
    });
    expect(response.status).toBe(404);
    expect(api.deleteBudget).not.toHaveBeenCalled();
  });

  it("deletes the budget and returns 204", async () => {
    api.deleteBudget.mockResolvedValue(undefined);
    const response = await DELETE(budgetRequest("DELETE"), context);
    expect(response.status).toBe(204);
    expect(api.deleteBudget).toHaveBeenCalledWith("session-token", BUDGET_ID);
    expect(await response.text()).not.toContain("session-token");
  });

  it("translates missing rows, auth and upstream failures", async () => {
    const { ApiError } = await import("@/lib/api/client");
    const cases = [
      { error: new ApiError("http", 404, "missing"), status: 404, code: "not_found" },
      { error: new ApiError("unauthorized", 401, "no"), status: 401, code: "unauthorized" },
      { error: new ApiError("forbidden", 403, "no"), status: 403, code: "forbidden" },
      { error: new ApiError("timeout", null, "slow"), status: 504, code: "upstream_timeout" },
      { error: new ApiError("network", null, "down"), status: 502, code: "upstream_unavailable" },
    ];
    for (const { error, status, code } of cases) {
      api.deleteBudget.mockRejectedValue(error);
      const response = await DELETE(budgetRequest("DELETE"), context);
      expect(response.status).toBe(status);
      await expect(response.json()).resolves.toEqual({ error: code });
    }
  });
});

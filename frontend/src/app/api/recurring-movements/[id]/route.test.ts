import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DELETE, PATCH } from "./route";

const session = vi.hoisted(() => ({ getSessionToken: vi.fn() }));
const api = vi.hoisted(() => ({
  updateRecurringMovement: vi.fn(),
  deactivateRecurringMovement: vi.fn(),
}));

vi.mock("@/lib/auth/session", () => session);
vi.mock("@/lib/api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/client")>();
  return {
    ...actual,
    updateRecurringMovement: api.updateRecurringMovement,
    deactivateRecurringMovement: api.deactivateRecurringMovement,
  };
});

const ORIGIN = "http://localhost:3000";
const RECURRING_ID = "11111111-1111-1111-1111-111111111111";
const CATEGORY_ID = "22222222-2222-2222-2222-222222222222";
const ACCOUNT_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const template = {
  id: RECURRING_ID,
  type: "expense",
  category_id: CATEGORY_ID,
  account_id: ACCOUNT_ID,
  amount: "50.00",
  description: "Rent",
  start_date: "2026-12-31",
  end_date: null,
};

function recurringRequest(
  method: "PATCH" | "DELETE",
  body?: unknown,
  id: string = RECURRING_ID,
  origin: string | null = ORIGIN,
) {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (origin) {
    headers.Origin = origin;
  }
  return new Request(`${ORIGIN}/api/recurring-movements/${id}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

const context = { params: Promise.resolve({ id: RECURRING_ID }) };

describe("PATCH /api/recurring-movements/[id]", () => {
  beforeEach(() => {
    session.getSessionToken.mockReset().mockResolvedValue("session-token");
    api.updateRecurringMovement.mockReset();
  });

  afterEach(() => vi.unstubAllGlobals());

  it("rejects a missing or mismatched Origin", async () => {
    for (const origin of [null, "http://evil.test"]) {
      const response = await PATCH(
        recurringRequest("PATCH", { amount: "55.00" }, RECURRING_ID, origin),
        context,
      );
      expect(response.status).toBe(403);
    }
    expect(api.updateRecurringMovement).not.toHaveBeenCalled();
  });

  it("treats a malformed id as not found without calling the backend", async () => {
    const response = await PATCH(
      recurringRequest("PATCH", { amount: "55.00" }, "bad"),
      { params: Promise.resolve({ id: "bad" }) },
    );
    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({ error: "not_found" });
    expect(api.updateRecurringMovement).not.toHaveBeenCalled();
  });

  it("validates immutable fields, explicit nulls and invalid values locally", async () => {
    for (const body of [
      {},
      { type: "income" },
      { start_date: "2026-12-01" },
      { category_id: null },
      { account_id: null },
      { amount: null },
      { category_id: "bad" },
      { account_id: "bad" },
      { amount: "0" },
      { amount: "-1" },
      { amount: "1.234" },
      { description: "a".repeat(256) },
      { description: 12 },
      { end_date: "2026-1-1" },
      { currency: "USD" },
    ]) {
      const response = await PATCH(recurringRequest("PATCH", body), context);
      expect(response.status).toBe(422);
      await expect(response.json()).resolves.toEqual({
        error: "invalid_recurring",
      });
    }
    expect(session.getSessionToken).not.toHaveBeenCalled();
    expect(api.updateRecurringMovement).not.toHaveBeenCalled();
  });

  it("returns 401 without a session cookie", async () => {
    session.getSessionToken.mockResolvedValue(null);
    const response = await PATCH(
      recurringRequest("PATCH", { amount: "55.00" }),
      context,
    );
    expect(response.status).toBe(401);
    expect(api.updateRecurringMovement).not.toHaveBeenCalled();
  });

  it("updates mutable fields and can clear description and end_date", async () => {
    api.updateRecurringMovement.mockResolvedValue({
      ...template,
      amount: "55.00",
      description: null,
      end_date: null,
    });
    const response = await PATCH(
      recurringRequest("PATCH", {
        category_id: CATEGORY_ID,
        account_id: ACCOUNT_ID,
        amount: " 55.00 ",
        description: "   ",
        end_date: null,
      }),
      context,
    );
    expect(response.status).toBe(200);
    expect(api.updateRecurringMovement).toHaveBeenCalledWith(
      "session-token",
      RECURRING_ID,
      {
        category_id: CATEGORY_ID,
        account_id: ACCOUNT_ID,
        amount: "55.00",
        description: null,
        end_date: null,
      },
    );
    await expect(response.json()).resolves.toEqual({
      recurring_movement: {
        ...template,
        amount: "55.00",
        description: null,
        end_date: null,
      },
    });

    api.updateRecurringMovement.mockResolvedValue({
      ...template,
      end_date: "2027-03-31",
    });
    const withEnd = await PATCH(
      recurringRequest("PATCH", { end_date: " 2027-03-31 " }),
      context,
    );
    expect(withEnd.status).toBe(200);
    expect(api.updateRecurringMovement).toHaveBeenLastCalledWith(
      "session-token",
      RECURRING_ID,
      { end_date: "2027-03-31" },
    );
  });

  it("translates missing rows, validation, auth and upstream failures", async () => {
    const { ApiError } = await import("@/lib/api/client");
    const cases = [
      { error: new ApiError("http", 404, "missing"), status: 404, code: "not_found" },
      { error: new ApiError("http", 422, "bad"), status: 422, code: "invalid_recurring" },
      { error: new ApiError("unauthorized", 401, "no"), status: 401, code: "unauthorized" },
      { error: new ApiError("forbidden", 403, "no"), status: 403, code: "forbidden" },
      { error: new ApiError("timeout", null, "slow"), status: 504, code: "upstream_timeout" },
      { error: new ApiError("network", null, "down"), status: 502, code: "upstream_unavailable" },
    ];
    for (const { error, status, code } of cases) {
      api.updateRecurringMovement.mockRejectedValue(error);
      const response = await PATCH(
        recurringRequest("PATCH", { amount: "55.00" }),
        context,
      );
      expect(response.status).toBe(status);
      await expect(response.json()).resolves.toEqual({ error: code });
    }
  });
});

describe("DELETE /api/recurring-movements/[id]", () => {
  beforeEach(() => {
    session.getSessionToken.mockReset().mockResolvedValue("session-token");
    api.deactivateRecurringMovement.mockReset();
  });

  it("rejects a missing Origin", async () => {
    const response = await DELETE(
      recurringRequest("DELETE", undefined, RECURRING_ID, null),
      context,
    );
    expect(response.status).toBe(403);
    expect(api.deactivateRecurringMovement).not.toHaveBeenCalled();
  });

  it("returns 401 without a session cookie", async () => {
    session.getSessionToken.mockResolvedValue(null);
    const response = await DELETE(recurringRequest("DELETE"), context);
    expect(response.status).toBe(401);
    expect(api.deactivateRecurringMovement).not.toHaveBeenCalled();
  });

  it("treats a malformed id as not found without calling the backend", async () => {
    const response = await DELETE(
      recurringRequest("DELETE", undefined, "bad"),
      { params: Promise.resolve({ id: "bad" }) },
    );
    expect(response.status).toBe(404);
    expect(api.deactivateRecurringMovement).not.toHaveBeenCalled();
  });

  it("deactivates the template and returns 204", async () => {
    api.deactivateRecurringMovement.mockResolvedValue(undefined);
    const response = await DELETE(recurringRequest("DELETE"), context);
    expect(response.status).toBe(204);
    expect(api.deactivateRecurringMovement).toHaveBeenCalledWith(
      "session-token",
      RECURRING_ID,
    );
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
      api.deactivateRecurringMovement.mockRejectedValue(error);
      const response = await DELETE(recurringRequest("DELETE"), context);
      expect(response.status).toBe(status);
      await expect(response.json()).resolves.toEqual({ error: code });
    }
  });
});

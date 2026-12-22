import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { POST } from "./route";

const session = vi.hoisted(() => ({ getSessionToken: vi.fn() }));
const api = vi.hoisted(() => ({ createBudget: vi.fn() }));

vi.mock("@/lib/auth/session", () => session);
vi.mock("@/lib/api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/client")>();
  return { ...actual, createBudget: api.createBudget };
});

const ORIGIN = "http://localhost:3000";
const CATEGORY_ID = "11111111-1111-1111-1111-111111111111";
const validBody = {
  category_id: CATEGORY_ID,
  period: "2026-12",
  amount: "100.00",
};
const budget = {
  id: "b1",
  category_id: CATEGORY_ID,
  period: "2026-12",
  amount: "100.00",
  spent: "25.50",
  remaining: "74.50",
  currency: "COP",
};

function createRequest(body: unknown, origin: string | null = ORIGIN) {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (origin) {
    headers.Origin = origin;
  }
  return new Request(`${ORIGIN}/api/budgets`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
}

describe("POST /api/budgets", () => {
  beforeEach(() => {
    session.getSessionToken.mockReset().mockResolvedValue("session-token");
    api.createBudget.mockReset();
  });

  afterEach(() => vi.unstubAllGlobals());

  it("rejects a missing or mismatched Origin", async () => {
    for (const origin of [null, "http://evil.test"]) {
      const response = await POST(createRequest(validBody, origin));
      expect(response.status).toBe(403);
      await expect(response.json()).resolves.toEqual({
        error: "forbidden_origin",
      });
    }
    expect(api.createBudget).not.toHaveBeenCalled();
  });

  it("rejects malformed JSON with 400", async () => {
    const request = new Request(`${ORIGIN}/api/budgets`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: ORIGIN },
      body: "{",
    });
    const response = await POST(request);
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({ error: "invalid_request" });
  });

  it("validates category, month and positive exact amounts before the backend", async () => {
    const invalidBodies = [
      { ...validBody, category_id: "not-a-uuid" },
      { ...validBody, category_id: null },
      { ...validBody, period: "2026-13" },
      { ...validBody, period: "2026-00" },
      { ...validBody, period: "2026-1" },
      { ...validBody, period: "0000-01" },
      { ...validBody, period: 202612 },
      { ...validBody, amount: 100 },
      { ...validBody, amount: "0" },
      { ...validBody, amount: "0.00" },
      { ...validBody, amount: "-1.00" },
      { ...validBody, amount: "1.234" },
      { ...validBody, amount: "1e3" },
      { ...validBody, amount: "1000000000000.00" },
      { ...validBody, amount: null },
    ];
    for (const body of invalidBodies) {
      const response = await POST(createRequest(body));
      expect(response.status).toBe(422);
      await expect(response.json()).resolves.toEqual({
        error: "invalid_budget",
      });
    }
    expect(session.getSessionToken).not.toHaveBeenCalled();
    expect(api.createBudget).not.toHaveBeenCalled();
  });

  it("returns 401 without a session cookie", async () => {
    session.getSessionToken.mockResolvedValue(null);
    const response = await POST(createRequest(validBody));
    expect(response.status).toBe(401);
    expect(api.createBudget).not.toHaveBeenCalled();
  });

  it("creates the budget with trimmed exact strings and hides the token", async () => {
    api.createBudget.mockResolvedValue(budget);
    const response = await POST(
      createRequest({ ...validBody, period: " 2026-12 ", amount: " 100.00 " }),
    );
    const body = await response.json();
    expect(response.status).toBe(201);
    expect(api.createBudget).toHaveBeenCalledWith("session-token", validBody);
    expect(body).toEqual({ budget });
    expect(JSON.stringify(body)).not.toContain("session-token");
    expect(typeof api.createBudget.mock.calls[0][1].amount).toBe("string");
  });

  it("translates duplicate, validation, auth, timeout and network failures", async () => {
    const { ApiError } = await import("@/lib/api/client");
    const cases = [
      { error: new ApiError("http", 409, "conflict"), status: 409, code: "duplicate_budget" },
      { error: new ApiError("http", 422, "bad"), status: 422, code: "invalid_budget" },
      { error: new ApiError("unauthorized", 401, "no"), status: 401, code: "unauthorized" },
      { error: new ApiError("forbidden", 403, "no"), status: 403, code: "forbidden" },
      { error: new ApiError("timeout", null, "slow"), status: 504, code: "upstream_timeout" },
      { error: new ApiError("network", null, "down"), status: 502, code: "upstream_unavailable" },
    ];
    for (const { error, status, code } of cases) {
      api.createBudget.mockRejectedValue(error);
      const response = await POST(createRequest(validBody));
      expect(response.status).toBe(status);
      await expect(response.json()).resolves.toEqual({ error: code });
    }
  });
});

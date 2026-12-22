import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { POST } from "./route";

const session = vi.hoisted(() => ({ getSessionToken: vi.fn() }));
const api = vi.hoisted(() => ({ createRecurringMovement: vi.fn() }));

vi.mock("@/lib/auth/session", () => session);
vi.mock("@/lib/api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/client")>();
  return { ...actual, createRecurringMovement: api.createRecurringMovement };
});

const ORIGIN = "http://localhost:3000";
const CATEGORY_ID = "11111111-1111-1111-1111-111111111111";
const ACCOUNT_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const validBody = {
  type: "expense",
  category_id: CATEGORY_ID,
  account_id: ACCOUNT_ID,
  amount: "50.00",
  description: "Rent",
  start_date: "2026-12-31",
  end_date: "2027-03-31",
};
const template = {
  id: "r1",
  ...validBody,
  end_date: "2027-03-31",
};

function createRequest(body: unknown, origin: string | null = ORIGIN) {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (origin) {
    headers.Origin = origin;
  }
  return new Request(`${ORIGIN}/api/recurring-movements`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
}

describe("POST /api/recurring-movements", () => {
  beforeEach(() => {
    session.getSessionToken.mockReset().mockResolvedValue("session-token");
    api.createRecurringMovement.mockReset();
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
    expect(api.createRecurringMovement).not.toHaveBeenCalled();
  });

  it("rejects malformed JSON with 400", async () => {
    const request = new Request(`${ORIGIN}/api/recurring-movements`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: ORIGIN },
      body: "{",
    });
    const response = await POST(request);
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({ error: "invalid_request" });
  });

  it("validates type, ownership ids, money, dates and description locally", async () => {
    const invalidBodies = [
      { ...validBody, type: "transfer" },
      { ...validBody, type: null },
      { ...validBody, category_id: "not-a-uuid" },
      { ...validBody, category_id: null },
      { ...validBody, account_id: "not-a-uuid" },
      { ...validBody, amount: 50 },
      { ...validBody, amount: "0" },
      { ...validBody, amount: "0.00" },
      { ...validBody, amount: "-1.00" },
      { ...validBody, amount: "1.234" },
      { ...validBody, amount: "1e3" },
      { ...validBody, amount: "1000000000000.00" },
      { ...validBody, start_date: "31/12/2026" },
      { ...validBody, start_date: "2026-12" },
      { ...validBody, start_date: undefined },
      { ...validBody, end_date: "2027-1-1" },
      { ...validBody, end_date: "2026-12-30" },
      { ...validBody, description: "a".repeat(256) },
      { ...validBody, description: 12 },
      { ...validBody, currency: "USD" },
    ];
    for (const body of invalidBodies) {
      const response = await POST(createRequest(body));
      expect(response.status).toBe(422);
      await expect(response.json()).resolves.toEqual({
        error: "invalid_recurring",
      });
    }
    expect(session.getSessionToken).not.toHaveBeenCalled();
    expect(api.createRecurringMovement).not.toHaveBeenCalled();
  });

  it("returns 401 without a session cookie", async () => {
    session.getSessionToken.mockResolvedValue(null);
    const response = await POST(createRequest(validBody));
    expect(response.status).toBe(401);
    expect(api.createRecurringMovement).not.toHaveBeenCalled();
  });

  it("creates a template with trimmed strings and optional nulls", async () => {
    api.createRecurringMovement.mockResolvedValue(template);
    const response = await POST(
      createRequest({
        ...validBody,
        amount: " 50.00 ",
        description: "  Rent  ",
        start_date: " 2026-12-31 ",
      }),
    );
    const body = await response.json();
    expect(response.status).toBe(201);
    expect(api.createRecurringMovement).toHaveBeenCalledWith(
      "session-token",
      validBody,
    );
    expect(body).toEqual({ recurring_movement: template });
    expect(JSON.stringify(body)).not.toContain("session-token");

    api.createRecurringMovement.mockResolvedValue({
      ...template,
      description: null,
      end_date: null,
    });
    const minimal = await POST(
      createRequest({
        type: "income",
        category_id: CATEGORY_ID,
        account_id: ACCOUNT_ID,
        amount: "10.00",
        start_date: "2026-12-01",
      }),
    );
    expect(minimal.status).toBe(201);
    expect(api.createRecurringMovement).toHaveBeenLastCalledWith(
      "session-token",
      {
        type: "income",
        category_id: CATEGORY_ID,
        account_id: ACCOUNT_ID,
        amount: "10.00",
        description: null,
        start_date: "2026-12-01",
        end_date: null,
      },
    );
  });

  it("translates validation, auth, not-found and upstream failures", async () => {
    const { ApiError } = await import("@/lib/api/client");
    const cases = [
      { error: new ApiError("http", 422, "bad"), status: 422, code: "invalid_recurring" },
      { error: new ApiError("http", 404, "missing"), status: 404, code: "not_found" },
      { error: new ApiError("unauthorized", 401, "no"), status: 401, code: "unauthorized" },
      { error: new ApiError("forbidden", 403, "no"), status: 403, code: "forbidden" },
      { error: new ApiError("timeout", null, "slow"), status: 504, code: "upstream_timeout" },
      { error: new ApiError("network", null, "down"), status: 502, code: "upstream_unavailable" },
    ];
    for (const { error, status, code } of cases) {
      api.createRecurringMovement.mockRejectedValue(error);
      const response = await POST(createRequest(validBody));
      expect(response.status).toBe(status);
      await expect(response.json()).resolves.toEqual({ error: code });
    }
  });
});

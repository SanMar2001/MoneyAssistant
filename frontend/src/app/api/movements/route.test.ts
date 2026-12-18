import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { POST } from "./route";

const session = vi.hoisted(() => ({ getSessionToken: vi.fn() }));
const api = vi.hoisted(() => ({ createMovement: vi.fn() }));

vi.mock("@/lib/auth/session", () => session);
vi.mock("@/lib/api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/client")>();
  return { ...actual, createMovement: api.createMovement };
});

const ORIGIN = "http://localhost:3000";
const CATEGORY_ID = "11111111-1111-1111-1111-111111111111";

const ACCOUNT_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const TRANSFER_ACCOUNT_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

const validBody = {
  type: "income",
  category_id: CATEGORY_ID,
  account_id: ACCOUNT_ID,
  transfer_account_id: null,
  amount: "12.50",
  occurred_at: "2026-12-14",
  description: "Salary",
};

function createRequest(body: unknown, origin: string | null = ORIGIN) {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (origin) {
    headers.Origin = origin;
  }
  return new Request(`${ORIGIN}/api/movements`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
}

describe("POST /api/movements", () => {
  beforeEach(() => {
    session.getSessionToken.mockReset();
    api.createMovement.mockReset();
    session.getSessionToken.mockResolvedValue("session-token");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("rejects a missing or mismatched Origin", async () => {
    for (const origin of [null, "http://evil.test"]) {
      const response = await POST(createRequest(validBody, origin));
      expect(response.status).toBe(403);
    }
    expect(api.createMovement).not.toHaveBeenCalled();
  });

  it("rejects invalid movements before calling the backend", async () => {
    const invalidBodies = [
      { ...validBody, type: "transfer" },
      { ...validBody, category_id: "not-a-uuid" },
      { ...validBody, transfer_account_id: TRANSFER_ACCOUNT_ID },
      { ...validBody, amount: 12.5 },
      { ...validBody, amount: "0" },
      { ...validBody, amount: "-1.00" },
      { ...validBody, amount: "1.234" },
      { ...validBody, occurred_at: "14/12/2026" },
      { ...validBody, description: "a".repeat(256) },
      {
        type: "transfer",
        category_id: null,
        account_id: ACCOUNT_ID,
        transfer_account_id: "not-a-uuid",
        amount: "12.50",
        occurred_at: "2026-12-14",
        description: null,
      },
      {
        type: "transfer",
        category_id: null,
        account_id: ACCOUNT_ID,
        transfer_account_id: ACCOUNT_ID,
        amount: "12.50",
        occurred_at: "2026-12-14",
        description: null,
      },
      {
        type: "transfer",
        category_id: CATEGORY_ID,
        account_id: ACCOUNT_ID,
        transfer_account_id: TRANSFER_ACCOUNT_ID,
        amount: "12.50",
        occurred_at: "2026-12-14",
        description: null,
      },
    ];

    for (const body of invalidBodies) {
      const response = await POST(createRequest(body));
      expect(response.status).toBe(422);
      await expect(response.json()).resolves.toEqual({
        error: "invalid_movement",
      });
    }
    expect(session.getSessionToken).not.toHaveBeenCalled();
    expect(api.createMovement).not.toHaveBeenCalled();
  });

  it("returns 401 without a session cookie", async () => {
    session.getSessionToken.mockResolvedValue(null);

    const response = await POST(createRequest(validBody));

    expect(response.status).toBe(401);
    expect(api.createMovement).not.toHaveBeenCalled();
  });

  it("creates the movement with the exact amount string", async () => {
    const movement = { id: "m1", ...validBody, currency: "COP" };
    api.createMovement.mockResolvedValue(movement);

    const response = await POST(
      createRequest({
        ...validBody,
        amount: " 12.50 ",
        description: "  Salary  ",
      }),
    );
    const body = await response.json();

    expect(response.status).toBe(201);
    expect(api.createMovement).toHaveBeenCalledWith("session-token", validBody);
    expect(body).toEqual({ movement });
    expect(JSON.stringify(body)).not.toContain("session-token");
    expect(typeof api.createMovement.mock.calls[0][1].amount).toBe("string");
  });

  it("accepts a transfer with null category and a distinct destination account", async () => {
    const transfer = {
      type: "transfer",
      category_id: null,
      account_id: ACCOUNT_ID,
      transfer_account_id: TRANSFER_ACCOUNT_ID,
      amount: "25.00",
      occurred_at: "2026-12-14",
      description: "ATM",
    };
    api.createMovement.mockResolvedValue({ id: "m2", ...transfer, currency: "COP" });

    const response = await POST(createRequest(transfer));

    expect(response.status).toBe(201);
    expect(api.createMovement).toHaveBeenCalledWith("session-token", transfer);
  });

  it("clears a blank description", async () => {
    api.createMovement.mockResolvedValue({ id: "m1" });

    await POST(createRequest({ ...validBody, description: "   " }));

    expect(api.createMovement).toHaveBeenCalledWith("session-token", {
      ...validBody,
      description: null,
    });
  });

  it("translates backend failures", async () => {
    const { ApiError } = await import("@/lib/api/client");
    const cases = [
      { error: new ApiError("unauthorized", 401, "no"), status: 401, code: "unauthorized" },
      { error: new ApiError("forbidden", 403, "no"), status: 403, code: "forbidden" },
      { error: new ApiError("http", 422, "bad"), status: 422, code: "invalid_movement" },
      { error: new ApiError("network", null, "down"), status: 502, code: "upstream_unavailable" },
      { error: new ApiError("timeout", null, "slow"), status: 504, code: "upstream_timeout" },
    ];

    for (const { error, status, code } of cases) {
      api.createMovement.mockRejectedValue(error);
      const response = await POST(createRequest(validBody));
      expect(response.status).toBe(status);
      await expect(response.json()).resolves.toEqual({ error: code });
    }
  });
});

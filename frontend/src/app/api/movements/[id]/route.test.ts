import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DELETE, PATCH } from "./route";

const session = vi.hoisted(() => ({ getSessionToken: vi.fn() }));
const api = vi.hoisted(() => ({
  updateMovement: vi.fn(),
  deleteMovement: vi.fn(),
}));

vi.mock("@/lib/auth/session", () => session);
vi.mock("@/lib/api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/client")>();
  return {
    ...actual,
    updateMovement: api.updateMovement,
    deleteMovement: api.deleteMovement,
  };
});

const ORIGIN = "http://localhost:3000";
const MOVEMENT_ID = "11111111-1111-1111-1111-111111111111";
const CATEGORY_ID = "22222222-2222-2222-2222-222222222222";
const validBody = {
  type: "expense",
  category_id: CATEGORY_ID,
  account_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  transfer_account_id: null,
  amount: "9.99",
  occurred_at: "2026-12-14",
  description: null,
};

function movementRequest(
  method: "PATCH" | "DELETE",
  body?: unknown,
  id: string = MOVEMENT_ID,
) {
  return new Request(`${ORIGIN}/api/movements/${id}`, {
    method,
    headers: { "Content-Type": "application/json", Origin: ORIGIN },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

const context = { params: Promise.resolve({ id: MOVEMENT_ID }) };

describe("PATCH /api/movements/[id]", () => {
  beforeEach(() => {
    session.getSessionToken.mockReset();
    api.updateMovement.mockReset();
    session.getSessionToken.mockResolvedValue("session-token");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("rejects a missing Origin", async () => {
    const request = new Request(`${ORIGIN}/api/movements/${MOVEMENT_ID}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(validBody),
    });

    const response = await PATCH(request, context);

    expect(response.status).toBe(403);
    expect(api.updateMovement).not.toHaveBeenCalled();
  });

  it("treats a malformed id as not found without calling the backend", async () => {
    const response = await PATCH(movementRequest("PATCH", validBody, "nope"), {
      params: Promise.resolve({ id: "nope" }),
    });

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({ error: "not_found" });
    expect(api.updateMovement).not.toHaveBeenCalled();
  });

  it("rejects an invalid body locally", async () => {
    const response = await PATCH(
      movementRequest("PATCH", { ...validBody, amount: 9.99 }),
      context,
    );

    expect(response.status).toBe(422);
    await expect(response.json()).resolves.toEqual({
      error: "invalid_movement",
    });
    expect(api.updateMovement).not.toHaveBeenCalled();
  });

  it("updates the movement with the exact amount string", async () => {
    const movement = { id: MOVEMENT_ID, ...validBody, currency: "COP" };
    api.updateMovement.mockResolvedValue(movement);

    const response = await PATCH(movementRequest("PATCH", validBody), context);

    expect(response.status).toBe(200);
    expect(api.updateMovement).toHaveBeenCalledWith(
      "session-token",
      MOVEMENT_ID,
      validBody,
    );
    await expect(response.json()).resolves.toEqual({ movement });
  });

  it("translates 404 and 422", async () => {
    const { ApiError } = await import("@/lib/api/client");
    for (const [status, code] of [
      [404, "not_found"],
      [422, "invalid_movement"],
    ] as const) {
      api.updateMovement.mockRejectedValue(new ApiError("http", status, "x"));
      const response = await PATCH(movementRequest("PATCH", validBody), context);
      expect(response.status).toBe(status);
      await expect(response.json()).resolves.toEqual({ error: code });
    }
  });
});

describe("DELETE /api/movements/[id]", () => {
  beforeEach(() => {
    session.getSessionToken.mockReset();
    api.deleteMovement.mockReset();
    session.getSessionToken.mockResolvedValue("session-token");
  });

  it("rejects a missing Origin", async () => {
    const request = new Request(`${ORIGIN}/api/movements/${MOVEMENT_ID}`, {
      method: "DELETE",
    });

    const response = await DELETE(request, context);

    expect(response.status).toBe(403);
    expect(api.deleteMovement).not.toHaveBeenCalled();
  });

  it("returns 401 without a session cookie", async () => {
    session.getSessionToken.mockResolvedValue(null);

    const response = await DELETE(movementRequest("DELETE"), context);

    expect(response.status).toBe(401);
    expect(api.deleteMovement).not.toHaveBeenCalled();
  });

  it("treats a malformed id as not found", async () => {
    const response = await DELETE(movementRequest("DELETE", undefined, "nope"), {
      params: Promise.resolve({ id: "nope" }),
    });

    expect(response.status).toBe(404);
    expect(api.deleteMovement).not.toHaveBeenCalled();
  });

  it("soft-deletes the movement", async () => {
    api.deleteMovement.mockResolvedValue(undefined);

    const response = await DELETE(movementRequest("DELETE"), context);

    expect(response.status).toBe(204);
    expect(api.deleteMovement).toHaveBeenCalledWith("session-token", MOVEMENT_ID);
  });

  it("translates 404 and network failures", async () => {
    const { ApiError } = await import("@/lib/api/client");
    const cases = [
      { error: new ApiError("http", 404, "no"), status: 404, code: "not_found" },
      { error: new ApiError("network", null, "down"), status: 502, code: "upstream_unavailable" },
    ];
    for (const { error, status, code } of cases) {
      api.deleteMovement.mockRejectedValue(error);
      const response = await DELETE(movementRequest("DELETE"), context);
      expect(response.status).toBe(status);
      await expect(response.json()).resolves.toEqual({ error: code });
    }
  });
});

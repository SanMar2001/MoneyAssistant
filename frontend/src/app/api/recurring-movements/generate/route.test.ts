import { beforeEach, describe, expect, it, vi } from "vitest";

import { POST } from "./route";

const session = vi.hoisted(() => ({ getSessionToken: vi.fn() }));
const api = vi.hoisted(() => ({ generateRecurringMovements: vi.fn() }));

vi.mock("@/lib/auth/session", () => session);
vi.mock("@/lib/api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/client")>();
  return { ...actual, generateRecurringMovements: api.generateRecurringMovements };
});

const ORIGIN = "http://localhost:3000";

function generateRequest(origin: string | null = ORIGIN) {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (origin) {
    headers.Origin = origin;
  }
  return new Request(`${ORIGIN}/api/recurring-movements/generate`, {
    method: "POST",
    headers,
  });
}

describe("POST /api/recurring-movements/generate", () => {
  beforeEach(() => {
    session.getSessionToken.mockReset().mockResolvedValue("session-token");
    api.generateRecurringMovements.mockReset();
  });

  it("rejects a missing or mismatched Origin", async () => {
    for (const origin of [null, "http://evil.test"]) {
      const response = await POST(generateRequest(origin));
      expect(response.status).toBe(403);
      await expect(response.json()).resolves.toEqual({
        error: "forbidden_origin",
      });
    }
    expect(api.generateRecurringMovements).not.toHaveBeenCalled();
  });

  it("returns 401 without a session cookie", async () => {
    session.getSessionToken.mockResolvedValue(null);
    const response = await POST(generateRequest());
    expect(response.status).toBe(401);
    expect(api.generateRecurringMovements).not.toHaveBeenCalled();
  });

  it("returns the generation result and hides the token", async () => {
    const generation = { generated_count: 2, movements: [] };
    api.generateRecurringMovements.mockResolvedValue(generation);
    const response = await POST(generateRequest());
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(api.generateRecurringMovements).toHaveBeenCalledWith("session-token");
    expect(body).toEqual({ generation });
    expect(JSON.stringify(body)).not.toContain("session-token");
  });

  it("translates auth, validation and upstream failures", async () => {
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
      api.generateRecurringMovements.mockRejectedValue(error);
      const response = await POST(generateRequest());
      expect(response.status).toBe(status);
      await expect(response.json()).resolves.toEqual({ error: code });
    }
  });
});

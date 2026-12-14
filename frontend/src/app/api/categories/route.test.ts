import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { POST } from "./route";

const session = vi.hoisted(() => ({ getSessionToken: vi.fn() }));
const api = vi.hoisted(() => ({ createCategory: vi.fn() }));

vi.mock("@/lib/auth/session", () => session);
vi.mock("@/lib/api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/client")>();
  return { ...actual, createCategory: api.createCategory };
});

const ORIGIN = "http://localhost:3000";

function createRequest(body: unknown, origin: string | null = ORIGIN) {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (origin) {
    headers.Origin = origin;
  }
  return new Request(`${ORIGIN}/api/categories`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
}

describe("POST /api/categories", () => {
  beforeEach(() => {
    session.getSessionToken.mockReset();
    api.createCategory.mockReset();
    session.getSessionToken.mockResolvedValue("session-token");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("rejects a missing or mismatched Origin", async () => {
    for (const origin of [null, "http://evil.test"]) {
      const response = await POST(createRequest({ name: "Food" }, origin));
      expect(response.status).toBe(403);
    }
    expect(api.createCategory).not.toHaveBeenCalled();
  });

  it("rejects invalid names before calling the backend", async () => {
    for (const name of ["", "   ", "a".repeat(101), 42]) {
      const response = await POST(createRequest({ name }));
      expect(response.status).toBe(422);
      await expect(response.json()).resolves.toEqual({ error: "invalid_name" });
    }
    expect(session.getSessionToken).not.toHaveBeenCalled();
    expect(api.createCategory).not.toHaveBeenCalled();
  });

  it("returns 401 without a session cookie", async () => {
    session.getSessionToken.mockResolvedValue(null);

    const response = await POST(createRequest({ name: "Food" }));

    expect(response.status).toBe(401);
    expect(api.createCategory).not.toHaveBeenCalled();
  });

  it("creates the category with the trimmed name and never exposes the token", async () => {
    const category = { id: "c1", name: "Food" };
    api.createCategory.mockResolvedValue(category);

    const response = await POST(createRequest({ name: "  Food  " }));
    const body = await response.json();

    expect(response.status).toBe(201);
    expect(api.createCategory).toHaveBeenCalledWith("session-token", "Food");
    expect(body).toEqual({ category });
    expect(JSON.stringify(body)).not.toContain("session-token");
  });

  it("translates a duplicate-name 409", async () => {
    const { ApiError } = await import("@/lib/api/client");
    api.createCategory.mockRejectedValue(
      new ApiError("http", 409, "conflict"),
    );

    const response = await POST(createRequest({ name: "Food" }));

    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toEqual({
      error: "duplicate_name",
    });
  });

  it("translates a backend 401", async () => {
    const { ApiError } = await import("@/lib/api/client");
    api.createCategory.mockRejectedValue(
      new ApiError("unauthorized", 401, "Unauthorized"),
    );

    const response = await POST(createRequest({ name: "Food" }));

    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toEqual({ error: "unauthorized" });
  });

  it("reports an unreachable backend distinctly", async () => {
    const { ApiError } = await import("@/lib/api/client");
    api.createCategory.mockRejectedValue(
      new ApiError("network", null, "Down"),
    );

    const response = await POST(createRequest({ name: "Food" }));

    expect(response.status).toBe(502);
    await expect(response.json()).resolves.toEqual({
      error: "upstream_unavailable",
    });
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  ApiError,
  createCategory,
  createMovement,
  deleteCategory,
  deleteMovement,
  getCurrentUser,
  listMovements,
  login,
  updateCategory,
  updateMovement,
} from "./client";

const profile = {
  id: "11111111-1111-1111-1111-111111111111",
  email: "user@example.com",
  full_name: "Test User",
  role: "user",
  active: true,
};

describe("API client", () => {
  beforeEach(() => {
    process.env.API_BASE_URL = "http://api.test";
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("sends the bearer token and returns the profile body", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      Response.json({ status: 200, body: profile }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(getCurrentUser("token-123")).resolves.toEqual(profile);

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("http://api.test/users/me");
    expect((init.headers as Record<string, string>).Authorization).toBe(
      "Bearer token-123",
    );
  });

  it("maps 401 and 403 to different typed errors", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(null, { status: 401 })),
    );
    await expect(login("a@b.co", "pw")).rejects.toMatchObject({
      name: "ApiError",
      kind: "unauthorized",
      status: 401,
    });

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(null, { status: 403 })),
    );
    await expect(login("a@b.co", "pw")).rejects.toMatchObject({
      kind: "forbidden",
      status: 403,
    });
  });

  it("maps timeouts and network failures clearly", async () => {
    const timeout = new Error("timed out");
    timeout.name = "TimeoutError";
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(timeout));
    await expect(getCurrentUser("token")).rejects.toMatchObject({
      kind: "timeout",
      status: null,
    });

    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("down")));
    await expect(getCurrentUser("token")).rejects.toMatchObject({
      kind: "network",
    });
  });

  it("marks non-auth failures as generic HTTP errors", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(null, { status: 500 })),
    );
    const error = await getCurrentUser("token").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ kind: "http", status: 500 });
  });

  it("calls category routes with the documented methods and paths", async () => {
    const fetchMock = vi.fn().mockImplementation(() =>
      Promise.resolve(
        Response.json({ status: 201, body: { id: "c1", name: "Food" } }),
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    await createCategory("token", "Food");
    await updateCategory("token", "c1", "Groceries");
    await deleteCategory("token", "c1");

    const calls = fetchMock.mock.calls as Array<[string, RequestInit]>;
    expect(calls[0][0]).toBe("http://api.test/categories/");
    expect(calls[0][1].method).toBe("POST");
    expect(calls[1][0]).toBe("http://api.test/categories/c1");
    expect(calls[1][1].method).toBe("PATCH");
    expect(calls[1][1].body).toBe(JSON.stringify({ name: "Groceries" }));
    expect(calls[2][0]).toBe("http://api.test/categories/c1");
    expect(calls[2][1].method).toBe("DELETE");
    for (const [, init] of calls) {
      expect((init.headers as Record<string, string>).Authorization).toBe(
        "Bearer token",
      );
    }
  });

  it("calls movement routes with exact decimal strings", async () => {
    const movement = {
      id: "m1",
      type: "income",
      category_id: "11111111-1111-1111-1111-111111111111",
      account_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      description: null,
      amount: "12.50",
      currency: "COP",
      occurred_at: "2026-12-14",
      created_at: "2026-12-14T10:00:00Z",
    };
    const fetchMock = vi.fn().mockImplementation(() =>
      Promise.resolve(Response.json({ status: 200, body: movement })),
    );
    vi.stubGlobal("fetch", fetchMock);

    const input = {
      type: "income" as const,
      category_id: "11111111-1111-1111-1111-111111111111",
      account_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      amount: "12.50",
      occurred_at: "2026-12-14",
      description: null,
    };
    await listMovements("token");
    await createMovement("token", input);
    await updateMovement("token", "m1", input);
    await deleteMovement("token", "m1");

    const calls = fetchMock.mock.calls as Array<[string, RequestInit]>;
    expect(calls[0][0]).toBe("http://api.test/movements/");
    expect(calls[0][1].method).toBe("GET");
    expect(calls[1][0]).toBe("http://api.test/movements/");
    expect(calls[1][1].method).toBe("POST");
    expect(calls[1][1].body).toBe(JSON.stringify(input));
    expect(JSON.parse(calls[1][1].body as string).amount).toBe("12.50");
    expect(calls[2][0]).toBe("http://api.test/movements/m1");
    expect(calls[2][1].method).toBe("PATCH");
    expect(calls[3][0]).toBe("http://api.test/movements/m1");
    expect(calls[3][1].method).toBe("DELETE");
    for (const [, init] of calls) {
      expect((init.headers as Record<string, string>).Authorization).toBe(
        "Bearer token",
      );
    }
  });
});

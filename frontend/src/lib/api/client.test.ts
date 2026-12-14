import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError, getCurrentUser, login } from "./client";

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
});

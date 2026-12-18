import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { POST } from "./route";

const session = vi.hoisted(() => ({ getSessionToken: vi.fn() }));
const api = vi.hoisted(() => ({ createAccount: vi.fn() }));

vi.mock("@/lib/auth/session", () => session);
vi.mock("@/lib/api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/client")>();
  return { ...actual, createAccount: api.createAccount };
});

const ORIGIN = "http://localhost:3000";
const account = {
  id: "a1",
  name: "Bank",
  is_default: false,
  opening_balance: "0.00",
  balance: "0.00",
};
const createRequest = (body: unknown, origin: string | null = ORIGIN) => {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (origin) headers.Origin = origin;
  return new Request(`${ORIGIN}/api/accounts`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
};

describe("POST /api/accounts", () => {
  beforeEach(() => {
    session.getSessionToken.mockReset().mockResolvedValue("session-token");
    api.createAccount.mockReset();
  });
  afterEach(() => vi.unstubAllGlobals());

  it("checks same origin and validates account names and opening balances", async () => {
    expect(
      (await POST(createRequest({ name: "Bank" }, "http://evil.test"))).status,
    ).toBe(403);
    for (const name of ["", "  ", "x".repeat(101), 12]) {
      expect((await POST(createRequest({ name }))).status).toBe(422);
    }
    for (const opening_balance of [
      12.5,
      "1.234",
      "",
      "  ",
      null,
      "1000000000000.00",
      "abc",
      "-",
    ]) {
      const response = await POST(
        createRequest({ name: "Bank", opening_balance }),
      );
      expect(response.status).toBe(422);
      await expect(response.json()).resolves.toEqual({
        error: "invalid_account",
      });
    }
    expect(api.createAccount).not.toHaveBeenCalled();
  });

  it("reacts to malformed JSON with 400", async () => {
    const request = new Request(`${ORIGIN}/api/accounts`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: ORIGIN },
      body: "{",
    });
    const response = await POST(request);
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({ error: "invalid_request" });
  });

  it("requires a session and creates the trimmed owner account", async () => {
    session.getSessionToken.mockResolvedValueOnce(null);
    expect((await POST(createRequest({ name: "Bank" }))).status).toBe(401);
    api.createAccount.mockResolvedValue(account);
    const response = await POST(createRequest({ name: " Bank " }));
    const body = await response.json();
    expect(response.status).toBe(201);
    expect(api.createAccount).toHaveBeenCalledWith("session-token", "Bank");
    expect(body).toEqual({ account });
    expect(JSON.stringify(body)).not.toContain("session-token");
  });

  it("forwards an optional exact opening balance string", async () => {
    const withBalance = { ...account, opening_balance: "-25.56", balance: "-25.56" };
    api.createAccount.mockResolvedValue(withBalance);

    const response = await POST(
      createRequest({ name: "Cash", opening_balance: " -25.56 " }),
    );

    expect(response.status).toBe(201);
    expect(api.createAccount).toHaveBeenCalledWith(
      "session-token",
      "Cash",
      "-25.56",
    );
    expect(typeof api.createAccount.mock.calls[0][2]).toBe("string");
    await expect(response.json()).resolves.toEqual({ account: withBalance });
  });

  it("maps a duplicate owner account name to 409", async () => {
    const { ApiError } = await import("@/lib/api/client");
    api.createAccount.mockRejectedValue(new ApiError("http", 409, "Conflict"));
    const response = await POST(createRequest({ name: "Bank" }));
    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toEqual({ error: "duplicate_account" });
  });

  it("translates backend auth, validation, timeout and network failures", async () => {
    const { ApiError } = await import("@/lib/api/client");
    const cases = [
      { error: new ApiError("unauthorized", 401, "no"), status: 401, code: "unauthorized" },
      { error: new ApiError("forbidden", 403, "no"), status: 403, code: "forbidden" },
      { error: new ApiError("http", 422, "bad"), status: 422, code: "invalid_account" },
      { error: new ApiError("timeout", null, "timeout"), status: 504, code: "upstream_timeout" },
      { error: new ApiError("network", null, "down"), status: 502, code: "upstream_unavailable" },
    ];
    for (const { error, status, code } of cases) {
      api.createAccount.mockRejectedValue(error);
      const response = await POST(createRequest({ name: "Bank" }));
      expect(response.status).toBe(status);
      await expect(response.json()).resolves.toEqual({ error: code });
    }
  });
});

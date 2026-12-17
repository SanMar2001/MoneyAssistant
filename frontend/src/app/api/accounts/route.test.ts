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
const createRequest = (body: unknown, origin: string | null = ORIGIN) => {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (origin) headers.Origin = origin;
  return new Request(`${ORIGIN}/api/accounts`, {
    method: "POST", headers, body: JSON.stringify(body),
  });
};

describe("POST /api/accounts", () => {
  beforeEach(() => {
    session.getSessionToken.mockReset().mockResolvedValue("session-token");
    api.createAccount.mockReset();
  });
  afterEach(() => vi.unstubAllGlobals());

  it("checks same origin and validates account names", async () => {
    expect((await POST(createRequest({ name: "Bank" }, "http://evil.test"))).status).toBe(403);
    for (const name of ["", "  ", "x".repeat(101), 12]) {
      expect((await POST(createRequest({ name }))).status).toBe(422);
    }
    expect(api.createAccount).not.toHaveBeenCalled();
  });

  it("requires a session and creates the trimmed owner account", async () => {
    session.getSessionToken.mockResolvedValueOnce(null);
    expect((await POST(createRequest({ name: "Bank" }))).status).toBe(401);
    api.createAccount.mockResolvedValue({ id: "a1", name: "Bank", is_default: false });
    const response = await POST(createRequest({ name: " Bank " }));
    expect(response.status).toBe(201);
    expect(api.createAccount).toHaveBeenCalledWith("session-token", "Bank");
    await expect(response.json()).resolves.toEqual({
      account: { id: "a1", name: "Bank", is_default: false },
    });
  });

  it("maps a duplicate owner account name to 409", async () => {
    const { ApiError } = await import("@/lib/api/client");
    api.createAccount.mockRejectedValue(new ApiError("http", 409, "Conflict"));
    const response = await POST(createRequest({ name: "Bank" }));
    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toEqual({ error: "duplicate_account" });
  });

  it("maps upstream timeout and network failures consistently", async () => {
    const { ApiError } = await import("@/lib/api/client");
    api.createAccount.mockRejectedValueOnce(new ApiError("timeout", null, "timeout"));
    const timeout = await POST(createRequest({ name: "Bank" }));
    expect(timeout.status).toBe(504);
    await expect(timeout.json()).resolves.toEqual({ error: "upstream_timeout" });

    api.createAccount.mockRejectedValueOnce(new ApiError("network", null, "down"));
    const network = await POST(createRequest({ name: "Bank" }));
    expect(network.status).toBe(502);
    await expect(network.json()).resolves.toEqual({ error: "upstream_unavailable" });
  });
});

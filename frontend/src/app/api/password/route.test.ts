import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { POST } from "./route";

const session = vi.hoisted(() => ({
  getSessionToken: vi.fn(),
  setSessionCookie: vi.fn(),
}));

vi.mock("@/lib/auth/session", () => session);

const ORIGIN = "http://localhost:3000";
const VALID = { current_password: "old-pass-1", new_password: "new-pass-2" };
const fetchMock = vi.fn();

function post(body: unknown, origin: string | null = ORIGIN) {
  return POST(
    new Request(`${ORIGIN}/api/password`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(origin ? { Origin: origin } : {}),
      },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
}

describe("POST /api/password", () => {
  beforeEach(() => {
    process.env.API_BASE_URL = "http://api.test";
    session.getSessionToken.mockReset().mockResolvedValue("old-jwt");
    session.setSessionCookie.mockReset();
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("rejects a missing or foreign Origin before calling the backend", async () => {
    for (const origin of [null, "http://evil.test"]) {
      const response = await post(VALID, origin);
      expect(response.status).toBe(403);
      await expect(response.json()).resolves.toEqual({
        error: "forbidden_origin",
      });
    }
    expect(fetchMock).not.toHaveBeenCalled();
    expect(session.setSessionCookie).not.toHaveBeenCalled();
  });

  it("replaces the cookie and never returns the token", async () => {
    fetchMock.mockResolvedValue(
      Response.json({ access_token: "new-jwt", token_type: "bearer" }),
    );

    const response = await post(VALID);
    const body = await response.text();

    expect(response.status).toBe(200);
    expect(session.setSessionCookie).toHaveBeenCalledExactlyOnceWith("new-jwt");
    expect(JSON.parse(body)).toEqual({ ok: true });
    expect(body).not.toContain("jwt");

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("http://api.test/users/me/password");
    expect(init.headers.Authorization).toBe("Bearer old-jwt");
    expect(JSON.parse(init.body)).toEqual(VALID);
  });

  it.each([
    ["not json", 400],
    [null, 400],
    [{ new_password: "new-pass-2" }, 400],
    [{ current_password: "", new_password: "new-pass-2" }, 400],
    [{ current_password: "old-pass-1", new_password: 12345678 }, 400],
    [{ current_password: "old-pass-1", new_password: "short" }, 422],
    [{ current_password: "old-pass-1", new_password: " ".repeat(8) }, 422],
    [{ current_password: "old-pass-1", new_password: "x".repeat(129) }, 422],
  ])("rejects the invalid body %j", async (body, status) => {
    expect((await post(body)).status).toBe(status);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("requires a session", async () => {
    session.getSessionToken.mockResolvedValue(null);
    expect((await post(VALID)).status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    [400, 400, "wrong_current_password"],
    [401, 401, "unauthorized"],
    [422, 422, "invalid_password"],
    [500, 502, "password_request_failed"],
  ])("maps backend %i to %i %s", async (backend, status, error) => {
    fetchMock.mockResolvedValue(new Response(null, { status: backend }));

    const response = await post(VALID);

    expect(response.status).toBe(status);
    await expect(response.json()).resolves.toEqual({ error });
    expect(session.setSessionCookie).not.toHaveBeenCalled();
  });

  it("distinguishes a timeout from an unreachable backend", async () => {
    fetchMock.mockRejectedValueOnce(
      Object.assign(new Error("timeout"), { name: "TimeoutError" }),
    );
    expect((await post(VALID)).status).toBe(504);

    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));
    expect((await post(VALID)).status).toBe(502);
  });
});

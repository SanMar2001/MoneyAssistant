import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DELETE, POST } from "./route";

const session = vi.hoisted(() => ({
  setSessionCookie: vi.fn(),
  clearSessionCookie: vi.fn(),
}));

vi.mock("@/lib/auth/session", () => session);

const ORIGIN = "http://localhost:3000";

function loginRequest(body: unknown, origin: string | null = ORIGIN) {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (origin) {
    headers.Origin = origin;
  }
  return new Request(`${ORIGIN}/api/session`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
}

describe("POST /api/session", () => {
  beforeEach(() => {
    process.env.API_BASE_URL = "http://api.test";
    session.setSessionCookie.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("rejects a missing or mismatched Origin before calling the backend", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    for (const origin of [null, "http://evil.test"]) {
      const response = await POST(
        loginRequest({ email: "a@b.co", password: "pw" }, origin),
      );
      expect(response.status).toBe(403);
    }
    expect(fetchMock).not.toHaveBeenCalled();
    expect(session.setSessionCookie).not.toHaveBeenCalled();
  });

  it("validates the request body", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const response = await POST(loginRequest({ email: "", password: "" }));

    expect(response.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("sets the cookie and never returns the token", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        Response.json({ access_token: "secret-jwt", token_type: "bearer" }),
      ),
    );

    const response = await POST(
      loginRequest({ email: "a@b.co", password: "pw" }),
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(session.setSessionCookie).toHaveBeenCalledWith("secret-jwt");
    expect(body).toEqual({ ok: true });
    expect(JSON.stringify(body)).not.toContain("secret-jwt");
  });

  it("translates backend 401 to invalid_credentials", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(null, { status: 401 })),
    );

    const response = await POST(
      loginRequest({ email: "a@b.co", password: "wrong" }),
    );

    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toEqual({
      error: "invalid_credentials",
    });
    expect(session.setSessionCookie).not.toHaveBeenCalled();
  });
});

describe("DELETE /api/session", () => {
  beforeEach(() => {
    session.clearSessionCookie.mockReset();
  });

  it("rejects a missing Origin", async () => {
    const response = await DELETE(
      new Request(`${ORIGIN}/api/session`, { method: "DELETE" }),
    );
    expect(response.status).toBe(403);
    expect(session.clearSessionCookie).not.toHaveBeenCalled();
  });

  it("clears the cookie for same-origin logout", async () => {
    const response = await DELETE(
      new Request(`${ORIGIN}/api/session`, {
        method: "DELETE",
        headers: { Origin: ORIGIN },
      }),
    );
    expect(response.status).toBe(204);
    expect(session.clearSessionCookie).toHaveBeenCalledOnce();
  });
});

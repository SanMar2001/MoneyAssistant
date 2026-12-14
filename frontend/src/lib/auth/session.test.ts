import { describe, expect, it, vi } from "vitest";

import { SESSION_COOKIE, sessionCookieOptions } from "./cookie";
import { clearSessionCookie, getSessionToken, setSessionCookie } from "./session";

const store = vi.hoisted(() => ({
  get: vi.fn(),
  set: vi.fn(),
  delete: vi.fn(),
}));

vi.mock("next/headers", () => ({
  cookies: vi.fn().mockResolvedValue(store),
}));

describe("session cookie", () => {
  it("reads the access token", async () => {
    store.get.mockReturnValue({ name: SESSION_COOKIE, value: "jwt" });
    await expect(getSessionToken()).resolves.toBe("jwt");
    expect(store.get).toHaveBeenCalledWith(SESSION_COOKIE);
  });

  it("writes the token with the ADR-0004 options", async () => {
    await setSessionCookie("jwt");
    expect(store.set).toHaveBeenCalledWith(
      SESSION_COOKIE,
      "jwt",
      expect.objectContaining({
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        secure: false,
      }),
    );
    expect(sessionCookieOptions).not.toHaveProperty("maxAge");
    expect(sessionCookieOptions).not.toHaveProperty("expires");
  });

  it("deletes the cookie on logout", async () => {
    await clearSessionCookie();
    expect(store.delete).toHaveBeenCalledWith(SESSION_COOKIE);
  });
});

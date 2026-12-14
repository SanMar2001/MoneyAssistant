// Cookie name and options from ADR-0004. Safe to import from proxy.ts.
export const SESSION_COOKIE = "ma_access_token";

export const sessionCookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
  // No maxAge/expires: session cookie. The JWT exp is the real limit.
};

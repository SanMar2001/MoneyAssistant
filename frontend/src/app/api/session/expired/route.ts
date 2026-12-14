import { NextResponse } from "next/server";

import { clearSessionCookie } from "@/lib/auth/session";

// Reached from Server Components when the backend rejects the stored token.
// A GET is used because redirect() only navigates; it clears the cookie and
// returns to /login, so a forged request can only force a logout.
export async function GET(request: Request) {
  await clearSessionCookie();
  return NextResponse.redirect(new URL("/login", request.url), 303);
}

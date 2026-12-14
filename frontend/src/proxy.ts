import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

import { SESSION_COOKIE } from "@/lib/auth/cookie";

// UX-only guard (ADR-0004). The backend remains the authorization authority.
export function proxy(request: NextRequest) {
  if (request.cookies.has(SESSION_COOKIE)) {
    return NextResponse.next();
  }
  return NextResponse.redirect(new URL("/login", request.url));
}

export const config = {
  // Public: /login, Route Handlers, and Next.js assets.
  matcher: ["/((?!login|api|_next|favicon\\.ico).*)"],
};

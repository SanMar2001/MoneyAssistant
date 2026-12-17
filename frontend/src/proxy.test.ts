import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";

import { SESSION_COOKIE } from "@/lib/auth/cookie";
import { proxy } from "./proxy";

describe("proxy", () => {
  it("redirects private routes to login without a session cookie", () => {
    const response = proxy(new NextRequest("http://localhost:3000/movements"));

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("http://localhost:3000/login");
  });

  it("lets requests with a session cookie pass through", () => {
    const request = new NextRequest("http://localhost:3000/categories", {
      headers: { cookie: `${SESSION_COOKIE}=token` },
    });

    const response = proxy(request);

    expect(response.status).toBe(200);
    expect(response.headers.get("location")).toBeNull();
  });
});

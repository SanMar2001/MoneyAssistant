import { createAccount } from "@/lib/api/client";
import { ApiError } from "@/lib/api/client";
import { isSameOrigin } from "@/lib/auth/origin";
import { getSessionToken } from "@/lib/auth/session";

export async function POST(request: Request) {
  if (!isSameOrigin(request)) {
    return Response.json({ error: "forbidden_origin" }, { status: 403 });
  }
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return Response.json({ error: "invalid_request" }, { status: 400 });
  }
  const name = typeof payload === "object" && payload !== null
    ? (payload as Record<string, unknown>).name : null;
  if (typeof name !== "string" || !name.trim() || name.trim().length > 100) {
    return Response.json({ error: "invalid_account" }, { status: 422 });
  }
  const token = await getSessionToken();
  if (!token) return Response.json({ error: "unauthorized" }, { status: 401 });
  try {
    const account = await createAccount(token, name.trim());
    return Response.json({ account }, { status: 201 });
  } catch (error) {
    if (error instanceof ApiError) {
      if (error.kind === "unauthorized") {
        return Response.json({ error: "unauthorized" }, { status: 401 });
      }
      if (error.kind === "forbidden") {
        return Response.json({ error: "forbidden" }, { status: 403 });
      }
      if (error.kind === "timeout") {
        return Response.json({ error: "upstream_timeout" }, { status: 504 });
      }
      if (error.kind === "network") {
        return Response.json({ error: "upstream_unavailable" }, { status: 502 });
      }
      if (error.status === 409) {
        return Response.json({ error: "duplicate_account" }, { status: 409 });
      }
    }
    return Response.json({ error: "account_request_failed" }, { status: 502 });
  }
}

import { ApiError, changePassword } from "@/lib/api/client";
import { isSameOrigin } from "@/lib/auth/origin";
import { getSessionToken, setSessionCookie } from "@/lib/auth/session";
import { isValidNewPassword } from "@/lib/password";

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

  const { current_password: current, new_password: next } = (payload ??
    {}) as Record<string, unknown>;
  if (typeof current !== "string" || !current || typeof next !== "string") {
    return Response.json({ error: "invalid_request" }, { status: 400 });
  }
  if (!isValidNewPassword(next)) {
    return Response.json({ error: "invalid_password" }, { status: 422 });
  }

  const token = await getSessionToken();
  if (!token) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  try {
    const { access_token } = await changePassword(token, current, next);
    // The previous token no longer works; the browser never sees either one.
    await setSessionCookie(access_token);
    return Response.json({ ok: true });
  } catch (error) {
    if (error instanceof ApiError) {
      if (error.kind === "unauthorized") {
        return Response.json({ error: "unauthorized" }, { status: 401 });
      }
      if (error.kind === "timeout") {
        return Response.json({ error: "upstream_timeout" }, { status: 504 });
      }
      if (error.kind === "network") {
        return Response.json(
          { error: "upstream_unavailable" },
          { status: 502 },
        );
      }
      if (error.status === 400) {
        return Response.json(
          { error: "wrong_current_password" },
          { status: 400 },
        );
      }
      if (error.status === 422) {
        return Response.json({ error: "invalid_password" }, { status: 422 });
      }
    }
    return Response.json({ error: "password_request_failed" }, { status: 502 });
  }
}

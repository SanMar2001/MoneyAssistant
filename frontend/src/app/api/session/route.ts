import { ApiError, login } from "@/lib/api/client";
import { isSameOrigin } from "@/lib/auth/origin";
import { clearSessionCookie, setSessionCookie } from "@/lib/auth/session";

function credentials(value: unknown): { email: string; password: string } | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }
  const { email, password } = value as Record<string, unknown>;
  if (typeof email !== "string" || typeof password !== "string") {
    return null;
  }
  const trimmedEmail = email.trim();
  if (!trimmedEmail || !password) {
    return null;
  }
  return { email: trimmedEmail, password };
}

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

  const parsed = credentials(payload);
  if (!parsed) {
    return Response.json({ error: "invalid_request" }, { status: 400 });
  }

  try {
    const { access_token } = await login(parsed.email, parsed.password);
    await setSessionCookie(access_token);
    return Response.json({ ok: true }, { status: 200 });
  } catch (error) {
    if (error instanceof ApiError) {
      if (error.kind === "unauthorized") {
        return Response.json(
          { error: "invalid_credentials" },
          { status: 401 },
        );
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
      if (error.kind === "http" && error.status === 422) {
        return Response.json({ error: "invalid_request" }, { status: 400 });
      }
    }
    return Response.json({ error: "session_failed" }, { status: 502 });
  }
}

export async function DELETE(request: Request) {
  if (!isSameOrigin(request)) {
    return Response.json({ error: "forbidden_origin" }, { status: 403 });
  }

  await clearSessionCookie();
  return new Response(null, { status: 204 });
}

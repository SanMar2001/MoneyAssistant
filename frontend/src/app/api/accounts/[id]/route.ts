import { deleteAccount, updateAccount } from "@/lib/api/client";
import {
  accountErrorResponse,
  isAccountId,
  parseAccountUpdate,
} from "@/lib/api/account-route";
import { isSameOrigin } from "@/lib/auth/origin";
import { getSessionToken } from "@/lib/auth/session";

type RouteContext = { params: Promise<{ id: string }> };

function notFound(): Response {
  return Response.json({ error: "not_found" }, { status: 404 });
}

export async function PATCH(request: Request, { params }: RouteContext) {
  if (!isSameOrigin(request)) {
    return Response.json({ error: "forbidden_origin" }, { status: 403 });
  }

  const { id } = await params;
  if (!isAccountId(id)) {
    return notFound();
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return Response.json({ error: "invalid_request" }, { status: 400 });
  }

  const input = parseAccountUpdate(payload);
  if (!input) {
    return Response.json({ error: "invalid_account" }, { status: 422 });
  }

  const token = await getSessionToken();
  if (!token) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  try {
    const account = await updateAccount(token, id, input);
    return Response.json({ account });
  } catch (error) {
    return accountErrorResponse(error, "duplicate_account");
  }
}

export async function DELETE(request: Request, { params }: RouteContext) {
  if (!isSameOrigin(request)) {
    return Response.json({ error: "forbidden_origin" }, { status: 403 });
  }

  const { id } = await params;
  if (!isAccountId(id)) {
    return notFound();
  }

  const token = await getSessionToken();
  if (!token) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  try {
    await deleteAccount(token, id);
    return new Response(null, { status: 204 });
  } catch (error) {
    return accountErrorResponse(error, "delete");
  }
}

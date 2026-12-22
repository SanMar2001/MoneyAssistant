import {
  deactivateRecurringMovement,
  updateRecurringMovement,
} from "@/lib/api/client";
import {
  isRecurringMovementId,
  parseRecurringMovementUpdate,
  recurringMovementErrorResponse,
} from "@/lib/api/recurring-route";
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
  if (!isRecurringMovementId(id)) {
    return notFound();
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return Response.json({ error: "invalid_request" }, { status: 400 });
  }

  const input = parseRecurringMovementUpdate(payload);
  if (!input) {
    return Response.json({ error: "invalid_recurring" }, { status: 422 });
  }

  const token = await getSessionToken();
  if (!token) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  try {
    const recurringMovement = await updateRecurringMovement(token, id, input);
    return Response.json({ recurring_movement: recurringMovement });
  } catch (error) {
    return recurringMovementErrorResponse(error);
  }
}

export async function DELETE(request: Request, { params }: RouteContext) {
  if (!isSameOrigin(request)) {
    return Response.json({ error: "forbidden_origin" }, { status: 403 });
  }

  const { id } = await params;
  if (!isRecurringMovementId(id)) {
    return notFound();
  }

  const token = await getSessionToken();
  if (!token) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  try {
    await deactivateRecurringMovement(token, id);
    return new Response(null, { status: 204 });
  } catch (error) {
    return recurringMovementErrorResponse(error);
  }
}

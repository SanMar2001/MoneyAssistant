import { createRecurringMovement } from "@/lib/api/client";
import {
  parseRecurringMovementCreate,
  recurringMovementErrorResponse,
} from "@/lib/api/recurring-route";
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

  const input = parseRecurringMovementCreate(payload);
  if (!input) {
    return Response.json({ error: "invalid_recurring" }, { status: 422 });
  }

  const token = await getSessionToken();
  if (!token) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  try {
    const recurringMovement = await createRecurringMovement(token, input);
    return Response.json({ recurring_movement: recurringMovement }, { status: 201 });
  } catch (error) {
    return recurringMovementErrorResponse(error);
  }
}

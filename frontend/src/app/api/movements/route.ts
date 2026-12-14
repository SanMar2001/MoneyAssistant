import { createMovement } from "@/lib/api/client";
import {
  movementErrorResponse,
  parseMovementInput,
} from "@/lib/api/movement-route";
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

  const input = parseMovementInput(payload);
  if (!input) {
    return Response.json({ error: "invalid_movement" }, { status: 422 });
  }

  const token = await getSessionToken();
  if (!token) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  try {
    const movement = await createMovement(token, input);
    return Response.json({ movement }, { status: 201 });
  } catch (error) {
    return movementErrorResponse(error);
  }
}

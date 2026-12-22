import { generateRecurringMovements } from "@/lib/api/client";
import { recurringMovementErrorResponse } from "@/lib/api/recurring-route";
import { isSameOrigin } from "@/lib/auth/origin";
import { getSessionToken } from "@/lib/auth/session";

export async function POST(request: Request) {
  if (!isSameOrigin(request)) {
    return Response.json({ error: "forbidden_origin" }, { status: 403 });
  }

  const token = await getSessionToken();
  if (!token) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  try {
    const generation = await generateRecurringMovements(token);
    return Response.json({ generation });
  } catch (error) {
    return recurringMovementErrorResponse(error);
  }
}

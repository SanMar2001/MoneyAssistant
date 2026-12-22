import { createBudget } from "@/lib/api/client";
import {
  budgetErrorResponse,
  parseBudgetCreate,
} from "@/lib/api/budget-route";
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

  const input = parseBudgetCreate(payload);
  if (!input) {
    return Response.json({ error: "invalid_budget" }, { status: 422 });
  }

  const token = await getSessionToken();
  if (!token) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  try {
    const budget = await createBudget(token, input);
    return Response.json({ budget }, { status: 201 });
  } catch (error) {
    return budgetErrorResponse(error);
  }
}

import { deleteBudget, updateBudget } from "@/lib/api/client";
import {
  budgetErrorResponse,
  isBudgetId,
  parseBudgetUpdate,
} from "@/lib/api/budget-route";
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
  if (!isBudgetId(id)) {
    return notFound();
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return Response.json({ error: "invalid_request" }, { status: 400 });
  }

  const input = parseBudgetUpdate(payload);
  if (!input) {
    return Response.json({ error: "invalid_budget" }, { status: 422 });
  }

  const token = await getSessionToken();
  if (!token) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  try {
    const budget = await updateBudget(token, id, input);
    return Response.json({ budget });
  } catch (error) {
    return budgetErrorResponse(error);
  }
}

export async function DELETE(request: Request, { params }: RouteContext) {
  if (!isSameOrigin(request)) {
    return Response.json({ error: "forbidden_origin" }, { status: 403 });
  }

  const { id } = await params;
  if (!isBudgetId(id)) {
    return notFound();
  }

  const token = await getSessionToken();
  if (!token) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  try {
    await deleteBudget(token, id);
    return new Response(null, { status: 204 });
  } catch (error) {
    return budgetErrorResponse(error);
  }
}

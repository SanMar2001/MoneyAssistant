import { deleteCategory, updateCategory } from "@/lib/api/client";
import {
  categoryErrorResponse,
  isCategoryId,
  parseCategoryName,
} from "@/lib/api/category-route";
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
  if (!isCategoryId(id)) {
    return notFound();
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return Response.json({ error: "invalid_request" }, { status: 400 });
  }

  const name = parseCategoryName(payload);
  if (!name) {
    return Response.json({ error: "invalid_name" }, { status: 422 });
  }

  const token = await getSessionToken();
  if (!token) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  try {
    const category = await updateCategory(token, id, name);
    return Response.json({ category });
  } catch (error) {
    return categoryErrorResponse(error, "duplicate_name");
  }
}

export async function DELETE(request: Request, { params }: RouteContext) {
  if (!isSameOrigin(request)) {
    return Response.json({ error: "forbidden_origin" }, { status: 403 });
  }

  const { id } = await params;
  if (!isCategoryId(id)) {
    return notFound();
  }

  const token = await getSessionToken();
  if (!token) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  try {
    await deleteCategory(token, id);
    return new Response(null, { status: 204 });
  } catch (error) {
    return categoryErrorResponse(error, "category_in_use");
  }
}

import { createCategory } from "@/lib/api/client";
import {
  categoryErrorResponse,
  parseCategoryName,
} from "@/lib/api/category-route";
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

  const name = parseCategoryName(payload);
  if (!name) {
    return Response.json({ error: "invalid_name" }, { status: 422 });
  }

  const token = await getSessionToken();
  if (!token) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  try {
    const category = await createCategory(token, name);
    return Response.json({ category }, { status: 201 });
  } catch (error) {
    return categoryErrorResponse(error, "duplicate_name");
  }
}

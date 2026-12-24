import { assistantErrorResponse, isActionId } from "@/lib/api/assistant-route";
import { confirmAssistantAction } from "@/lib/api/client";
import { isSameOrigin } from "@/lib/auth/origin";
import { getSessionToken } from "@/lib/auth/session";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: Request, { params }: RouteContext) {
  if (!isSameOrigin(request)) {
    return Response.json({ error: "forbidden_origin" }, { status: 403 });
  }

  const { id } = await params;
  if (!isActionId(id)) {
    return Response.json({ error: "not_found" }, { status: 404 });
  }

  const token = await getSessionToken();
  if (!token) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  try {
    await confirmAssistantAction(token, id);
    return new Response(null, { status: 204 });
  } catch (error) {
    return assistantErrorResponse(error);
  }
}

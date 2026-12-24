import {
  assistantErrorResponse,
  parseChatMessages,
} from "@/lib/api/assistant-route";
import { sendAssistantMessage } from "@/lib/api/client";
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

  const messages = parseChatMessages(payload);
  if (!messages) {
    return Response.json({ error: "invalid_request" }, { status: 422 });
  }

  const token = await getSessionToken();
  if (!token) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  try {
    return Response.json(await sendAssistantMessage(token, messages));
  } catch (error) {
    return assistantErrorResponse(error);
  }
}

import { MAX_HISTORY_MESSAGES, MAX_MESSAGE_LENGTH } from "@/lib/assistant";

import { ApiError } from "./client";
import type { AssistantMessage } from "./types";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Mirrors AssistantChatRequest; only role and content are forwarded.
export function parseChatMessages(value: unknown): AssistantMessage[] | null {
  const messages = (value as { messages?: unknown } | null)?.messages;
  if (
    !Array.isArray(messages) ||
    messages.length < 1 ||
    messages.length > MAX_HISTORY_MESSAGES
  ) {
    return null;
  }
  const parsed: AssistantMessage[] = [];
  for (const message of messages) {
    const { content, role } = (message ?? {}) as Record<string, unknown>;
    if (
      (role !== "user" && role !== "assistant") ||
      typeof content !== "string" ||
      !content.trim() ||
      Array.from(content).length > MAX_MESSAGE_LENGTH
    ) {
      return null;
    }
    parsed.push({ role, content });
  }
  return parsed.at(-1)?.role === "user" ? parsed : null;
}

export function isActionId(value: string): boolean {
  return UUID.test(value);
}

const STATUS_CODES: Record<number, string> = {
  404: "not_found",
  409: "already_confirmed",
  410: "expired",
  422: "invalid_request",
  502: "invalid_reply",
  503: "assistant_unavailable",
  504: "assistant_timeout",
};

export function assistantErrorResponse(error: unknown): Response {
  if (error instanceof ApiError) {
    if (error.kind === "unauthorized") {
      return Response.json({ error: "unauthorized" }, { status: 401 });
    }
    if (error.kind === "forbidden") {
      return Response.json({ error: "forbidden" }, { status: 403 });
    }
    if (error.kind === "timeout") {
      return Response.json({ error: "upstream_timeout" }, { status: 504 });
    }
    if (error.kind === "network") {
      return Response.json({ error: "upstream_unavailable" }, { status: 502 });
    }
    if (error.status !== null && error.status in STATUS_CODES) {
      return Response.json(
        { error: STATUS_CODES[error.status] },
        { status: error.status },
      );
    }
  }
  return Response.json({ error: "assistant_request_failed" }, { status: 502 });
}

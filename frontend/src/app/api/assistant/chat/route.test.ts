import { beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api/client";

import { POST } from "./route";

const session = vi.hoisted(() => ({ getSessionToken: vi.fn() }));
const api = vi.hoisted(() => ({ sendAssistantMessage: vi.fn() }));

vi.mock("@/lib/auth/session", () => session);
vi.mock("@/lib/api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/client")>();
  return { ...actual, sendAssistantMessage: api.sendAssistantMessage };
});

const ORIGIN = "http://localhost:3000";
const messages = [{ role: "user", content: "hola" }];

function chatRequest(body: unknown, origin: string | null = ORIGIN) {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (origin) {
    headers.Origin = origin;
  }
  return new Request(`${ORIGIN}/api/assistant/chat`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
}

describe("POST /api/assistant/chat", () => {
  beforeEach(() => {
    session.getSessionToken.mockReset().mockResolvedValue("session-token");
    api.sendAssistantMessage.mockReset().mockResolvedValue({ reply: "ok" });
  });

  it("rejects a missing or mismatched Origin", async () => {
    for (const origin of [null, "http://evil.test"]) {
      const response = await POST(chatRequest({ messages }, origin));
      expect(response.status).toBe(403);
    }
    expect(api.sendAssistantMessage).not.toHaveBeenCalled();
  });

  it("returns 401 without a session cookie", async () => {
    session.getSessionToken.mockResolvedValue(null);
    expect((await POST(chatRequest({ messages }))).status).toBe(401);
    expect(api.sendAssistantMessage).not.toHaveBeenCalled();
  });

  it.each([
    {},
    { messages: [] },
    { messages: Array(41).fill(messages[0]) },
    { messages: [{ role: "system", content: "x" }] },
    { messages: [{ role: "user", content: "  " }] },
    { messages: [{ role: "user", content: "a".repeat(4001) }] },
    { messages: [...messages, { role: "assistant", content: "x" }] },
  ])("rejects invalid conversations %#", async (body) => {
    expect((await POST(chatRequest(body))).status).toBe(422);
    expect(api.sendAssistantMessage).not.toHaveBeenCalled();
  });

  it("forwards only role and content and hides the token", async () => {
    const response = await POST(
      chatRequest({ messages: [{ ...messages[0], tool_calls: [] }] }),
    );
    expect(api.sendAssistantMessage).toHaveBeenCalledWith(
      "session-token",
      messages,
    );
    await expect(response.json()).resolves.toEqual({ reply: "ok" });
  });

  it.each([
    [new ApiError("unauthorized", 401, ""), 401, "unauthorized"],
    [new ApiError("forbidden", 403, ""), 403, "forbidden"],
    [new ApiError("timeout", null, ""), 504, "upstream_timeout"],
    [new ApiError("network", null, ""), 502, "upstream_unavailable"],
    [new ApiError("http", 422, ""), 422, "invalid_request"],
    [new ApiError("http", 502, ""), 502, "invalid_reply"],
    [new ApiError("http", 503, ""), 503, "assistant_unavailable"],
    [new ApiError("http", 504, ""), 504, "assistant_timeout"],
    [new ApiError("http", 500, ""), 502, "assistant_request_failed"],
  ])("maps %s", async (error, status, code) => {
    api.sendAssistantMessage.mockRejectedValue(error);
    const response = await POST(chatRequest({ messages }));
    expect(response.status).toBe(status);
    await expect(response.json()).resolves.toEqual({ error: code });
  });
});

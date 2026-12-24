import { beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api/client";

import { POST } from "./route";

const session = vi.hoisted(() => ({ getSessionToken: vi.fn() }));
const api = vi.hoisted(() => ({ confirmAssistantAction: vi.fn() }));

vi.mock("@/lib/auth/session", () => session);
vi.mock("@/lib/api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/client")>();
  return { ...actual, confirmAssistantAction: api.confirmAssistantAction };
});

const ORIGIN = "http://localhost:3000";
const ID = "3f2b8c1a-0000-4000-8000-000000000001";

function confirm(id = ID, origin: string | null = ORIGIN) {
  return POST(
    new Request(`${ORIGIN}/api/assistant/actions/${id}/confirm`, {
      method: "POST",
      headers: origin ? { Origin: origin } : {},
    }),
    { params: Promise.resolve({ id }) },
  );
}

describe("POST /api/assistant/actions/[id]/confirm", () => {
  beforeEach(() => {
    session.getSessionToken.mockReset().mockResolvedValue("session-token");
    api.confirmAssistantAction.mockReset().mockResolvedValue(undefined);
  });

  it("requires same origin, a session and a well-formed id", async () => {
    expect((await confirm(ID, null)).status).toBe(403);
    expect((await confirm(ID, "http://evil.test")).status).toBe(403);
    expect((await confirm("../me")).status).toBe(404);
    session.getSessionToken.mockResolvedValue(null);
    expect((await confirm()).status).toBe(401);
    expect(api.confirmAssistantAction).not.toHaveBeenCalled();
  });

  it("confirms with the session token", async () => {
    expect((await confirm()).status).toBe(204);
    expect(api.confirmAssistantAction).toHaveBeenCalledWith("session-token", ID);
  });

  it.each([
    [404, "not_found"],
    [409, "already_confirmed"],
    [410, "expired"],
    [422, "invalid_request"],
  ])("keeps the backend's %i", async (status, code) => {
    api.confirmAssistantAction.mockRejectedValue(
      new ApiError("http", status, ""),
    );
    const response = await confirm();
    expect(response.status).toBe(status);
    await expect(response.json()).resolves.toEqual({ error: code });
  });
});

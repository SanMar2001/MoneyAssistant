import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api/client";

import AssistantPage from "./page";

const session = vi.hoisted(() => ({ getSessionToken: vi.fn() }));
const api = vi.hoisted(() => ({
  listAccounts: vi.fn(),
  listCategories: vi.fn(),
}));
const redirect = vi.hoisted(() =>
  vi.fn((url: string) => {
    throw new Error(`redirect:${url}`);
  }),
);

vi.mock("@/lib/auth/session", () => session);
vi.mock("@/lib/api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/client")>()),
  ...api,
}));
vi.mock("next/navigation", () => ({
  redirect,
  useRouter: () => ({ refresh: vi.fn(), replace: vi.fn() }),
}));

afterEach(cleanup);

describe("/assistant", () => {
  it("redirects without a session and on an expired one", async () => {
    session.getSessionToken.mockResolvedValue(null);
    await expect(AssistantPage()).rejects.toThrow("redirect:/login");

    session.getSessionToken.mockResolvedValue("token");
    api.listCategories.mockResolvedValue([]);
    api.listAccounts.mockRejectedValue(new ApiError("unauthorized", 401, ""));
    await expect(AssistantPage()).rejects.toThrow(
      "redirect:/api/session/expired",
    );
  });

  it("keeps the chat when the names cannot be loaded", async () => {
    session.getSessionToken.mockResolvedValue("token");
    api.listCategories.mockResolvedValue([]);
    api.listAccounts.mockRejectedValue(new ApiError("network", null, ""));
    render(await AssistantPage());
    expect(
      screen.getByRole("heading", { level: 1, name: "Asistente" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("textbox")).toBeInTheDocument();
  });
});

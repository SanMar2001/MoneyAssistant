import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api/client";

const mocks = vi.hoisted(() => ({
  getSessionToken: vi.fn(),
  listCategories: vi.fn(),
  redirect: vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  }),
  router: { replace: vi.fn(), refresh: vi.fn() },
}));

vi.mock("next/navigation", () => ({
  redirect: mocks.redirect,
  useRouter: () => mocks.router,
}));
vi.mock("@/lib/auth/session", () => ({
  getSessionToken: mocks.getSessionToken,
}));
vi.mock("@/lib/api/client", async () => {
  const actual =
    await vi.importActual<typeof import("@/lib/api/client")>("@/lib/api/client");
  return { ...actual, listCategories: mocks.listCategories };
});

import CategoriesPage from "./page";

beforeEach(() => {
  mocks.getSessionToken.mockReset().mockResolvedValue("token-123");
  mocks.listCategories.mockReset();
  mocks.redirect.mockClear();
});

afterEach(cleanup);

describe("CategoriesPage", () => {
  it("renders the owner categories", async () => {
    mocks.listCategories.mockResolvedValue([
      { id: "c1", name: "Comida" },
    ]);

    render(await CategoriesPage());

    expect(screen.getByRole("heading", { level: 1, name: "Categories" })).toBeInTheDocument();
    expect(screen.getByText("Comida")).toBeInTheDocument();
    expect(mocks.listCategories).toHaveBeenCalledWith("token-123");
  });

  it("redirects to login without a session and to expiry on 401", async () => {
    mocks.getSessionToken.mockResolvedValue(null);
    await expect(CategoriesPage()).rejects.toThrow("NEXT_REDIRECT:/login");
    expect(mocks.listCategories).not.toHaveBeenCalled();

    mocks.getSessionToken.mockResolvedValue("token-123");
    mocks.listCategories.mockRejectedValueOnce(
      new ApiError("unauthorized", 401, "Unauthorized"),
    );
    await expect(CategoriesPage()).rejects.toThrow(
      "NEXT_REDIRECT:/api/session/expired",
    );
  });

  it("shows forbidden, network, timeout and server errors distinctly", async () => {
    mocks.listCategories.mockRejectedValueOnce(
      new ApiError("forbidden", 403, "Forbidden"),
    );
    render(await CategoriesPage());
    expect(screen.getByRole("alert")).toHaveTextContent("Access denied");
    cleanup();

    mocks.listCategories.mockRejectedValueOnce(
      new ApiError("network", null, "Could not reach the API"),
    );
    render(await CategoriesPage());
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Could not reach the backend",
    );
    cleanup();

    mocks.listCategories.mockRejectedValueOnce(
      new ApiError("timeout", null, "timed out"),
    );
    render(await CategoriesPage());
    expect(screen.getByRole("alert")).toHaveTextContent("The server took too long");
    cleanup();

    mocks.listCategories.mockRejectedValueOnce(
      new ApiError("http", 500, "failed"),
    );
    render(await CategoriesPage());
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Could not load your categories. Try again later.",
    );
  });
});

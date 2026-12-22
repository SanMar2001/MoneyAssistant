import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api/client";

const mocks = vi.hoisted(() => ({
  getSessionToken: vi.fn(),
  listBudgets: vi.fn(),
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
  return {
    ...actual,
    listBudgets: mocks.listBudgets,
    listCategories: mocks.listCategories,
  };
});

import BudgetsPage from "./page";

beforeEach(() => {
  mocks.getSessionToken.mockReset().mockResolvedValue("token-123");
  mocks.listBudgets.mockReset().mockResolvedValue([
    {
      id: "b1",
      category_id: "c1",
      period: "2026-12",
      amount: "100000.00",
      spent: "25000.00",
      remaining: "75000.00",
      currency: "COP",
    },
  ]);
  mocks.listCategories.mockReset().mockResolvedValue([
    { id: "c1", name: "Comida" },
  ]);
  mocks.redirect.mockClear();
});

afterEach(cleanup);

describe("BudgetsPage", () => {
  it("renders the owner budgets and categories", async () => {
    render(await BudgetsPage());

    expect(
      screen.getByRole("heading", { level: 1, name: "Budgets" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Comida · 2026-12")).toBeInTheDocument();
    expect(screen.getByText("Remaining: 75000.00 COP")).toBeInTheDocument();
    expect(mocks.listBudgets).toHaveBeenCalledWith("token-123");
    expect(mocks.listCategories).toHaveBeenCalledWith("token-123");
  });

  it("links to categories when the owner has no categories", async () => {
    mocks.listBudgets.mockResolvedValue([]);
    mocks.listCategories.mockResolvedValue([]);

    render(await BudgetsPage());

    expect(screen.getByText("No categories yet")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Create a category" }),
    ).toHaveAttribute("href", "/categories");
  });

  it("redirects to login without a session and to expiry on 401", async () => {
    mocks.getSessionToken.mockResolvedValue(null);
    await expect(BudgetsPage()).rejects.toThrow("NEXT_REDIRECT:/login");
    expect(mocks.listBudgets).not.toHaveBeenCalled();

    mocks.getSessionToken.mockResolvedValue("token-123");
    mocks.listBudgets.mockRejectedValueOnce(
      new ApiError("unauthorized", 401, "Unauthorized"),
    );
    await expect(BudgetsPage()).rejects.toThrow(
      "NEXT_REDIRECT:/api/session/expired",
    );
  });

  it("shows forbidden, network, timeout and server errors distinctly", async () => {
    mocks.listBudgets.mockRejectedValueOnce(
      new ApiError("forbidden", 403, "Forbidden"),
    );
    render(await BudgetsPage());
    expect(screen.getByRole("alert")).toHaveTextContent("Access denied");
    cleanup();

    mocks.listBudgets.mockRejectedValueOnce(
      new ApiError("network", null, "Could not reach the API"),
    );
    render(await BudgetsPage());
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Could not reach the backend",
    );
    cleanup();

    mocks.listBudgets.mockRejectedValueOnce(
      new ApiError("timeout", null, "timed out"),
    );
    render(await BudgetsPage());
    expect(screen.getByRole("alert")).toHaveTextContent(
      "The server took too long",
    );
    cleanup();

    mocks.listBudgets.mockRejectedValueOnce(
      new ApiError("http", 500, "failed"),
    );
    render(await BudgetsPage());
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Could not load your budgets. Try again later.",
    );
  });
});

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api/client";

const mocks = vi.hoisted(() => ({
  getSessionToken: vi.fn(),
  listAccounts: vi.fn(),
  listCategories: vi.fn(),
  listRecurringMovements: vi.fn(),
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
    listAccounts: mocks.listAccounts,
    listCategories: mocks.listCategories,
    listRecurringMovements: mocks.listRecurringMovements,
  };
});

import RecurringMovementsPage from "./page";

beforeEach(() => {
  mocks.getSessionToken.mockReset().mockResolvedValue("token-123");
  mocks.listAccounts.mockReset().mockResolvedValue([
    {
      id: "a1",
      name: "Efectivo",
      is_default: true,
      opening_balance: "0.00",
      balance: "0.00",
    },
  ]);
  mocks.listCategories.mockReset().mockResolvedValue([
    { id: "c1", name: "Comida" },
  ]);
  mocks.listRecurringMovements.mockReset().mockResolvedValue([
    {
      id: "r1",
      type: "expense",
      category_id: "c1",
      account_id: "a1",
      amount: "50.00",
      description: "Rent",
      start_date: "2026-12-31",
      end_date: null,
    },
  ]);
  mocks.redirect.mockClear();
});

afterEach(cleanup);

describe("RecurringMovementsPage", () => {
  it("renders the owner templates and prerequisites", async () => {
    render(await RecurringMovementsPage());

    expect(
      screen.getByRole("heading", { level: 1, name: "Recurring movements" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Expense · Comida")).toBeInTheDocument();
    expect(mocks.listRecurringMovements).toHaveBeenCalledWith("token-123");
    expect(mocks.listCategories).toHaveBeenCalledWith("token-123");
    expect(mocks.listAccounts).toHaveBeenCalledWith("token-123");
  });

  it("links to categories and accounts when they are missing", async () => {
    mocks.listCategories.mockResolvedValue([]);
    render(await RecurringMovementsPage());
    expect(screen.getByText("No categories yet")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Create a category" }),
    ).toHaveAttribute("href", "/categories");
    cleanup();

    mocks.listCategories.mockResolvedValue([{ id: "c1", name: "Comida" }]);
    mocks.listAccounts.mockResolvedValue([]);
    render(await RecurringMovementsPage());
    expect(screen.getByText("No accounts yet")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Manage accounts" }),
    ).toHaveAttribute("href", "/accounts");
  });

  it("redirects to login without a session and to expiry on 401", async () => {
    mocks.getSessionToken.mockResolvedValue(null);
    await expect(RecurringMovementsPage()).rejects.toThrow(
      "NEXT_REDIRECT:/login",
    );
    expect(mocks.listRecurringMovements).not.toHaveBeenCalled();

    mocks.getSessionToken.mockResolvedValue("token-123");
    mocks.listRecurringMovements.mockRejectedValueOnce(
      new ApiError("unauthorized", 401, "Unauthorized"),
    );
    await expect(RecurringMovementsPage()).rejects.toThrow(
      "NEXT_REDIRECT:/api/session/expired",
    );
  });

  it("shows forbidden, network, timeout and server errors distinctly", async () => {
    mocks.listRecurringMovements.mockRejectedValueOnce(
      new ApiError("forbidden", 403, "Forbidden"),
    );
    render(await RecurringMovementsPage());
    expect(screen.getByRole("alert")).toHaveTextContent("Access denied");
    cleanup();

    mocks.listRecurringMovements.mockRejectedValueOnce(
      new ApiError("network", null, "Could not reach the API"),
    );
    render(await RecurringMovementsPage());
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Could not reach the backend",
    );
    cleanup();

    mocks.listRecurringMovements.mockRejectedValueOnce(
      new ApiError("timeout", null, "timed out"),
    );
    render(await RecurringMovementsPage());
    expect(screen.getByRole("alert")).toHaveTextContent(
      "The server took too long",
    );
    cleanup();

    mocks.listRecurringMovements.mockRejectedValueOnce(
      new ApiError("http", 500, "failed"),
    );
    render(await RecurringMovementsPage());
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Could not load your recurring movements. Try again later.",
    );
  });
});

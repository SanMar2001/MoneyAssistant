import { cleanup, render, screen } from "@/test/english";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api/client";

const mocks = vi.hoisted(() => ({
  getSessionToken: vi.fn(),
  listAccounts: vi.fn(),
  listCategories: vi.fn(),
  listMovements: vi.fn(),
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
    listMovements: mocks.listMovements,
  };
});

import MovementsPage from "./page";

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
  mocks.listMovements.mockReset().mockResolvedValue([]);
  mocks.redirect.mockClear();
});

afterEach(cleanup);

function renderPage(query: Record<string, string> = { month: "2026-12" }) {
  return MovementsPage({ searchParams: Promise.resolve(query) });
}

describe("MovementsPage", () => {
  it("lets a date range replace the month, ignoring impossible dates", async () => {
    await renderPage({ month: "2026-12", date_from: "2026-01-15", date_to: "2026-02-31" });

    expect(mocks.listMovements).toHaveBeenCalledWith(
      "token-123",
      expect.objectContaining({ date_from: "2026-01-15", date_to: "" }),
    );
    mocks.listMovements.mockClear();

    await renderPage({ date_from: "2026-03-02", date_to: "2026-03-01" });
    expect(mocks.listMovements).not.toHaveBeenCalled();
  });

  it("asks the backend only for the month and valid filters in the URL", async () => {
    await renderPage({
      month: "2028-02",
      type: "transfer",
      account_id: "0b7c1f9e-2a4d-4a9b-9d1e-5f3c8a2b6c10",
      category_id: "not-an-id",
    });

    expect(mocks.listMovements).toHaveBeenCalledWith("token-123", {
      date_from: "2028-02-01",
      date_to: "2028-02-29",
      type: "transfer",
      category_id: "",
      account_id: "0b7c1f9e-2a4d-4a9b-9d1e-5f3c8a2b6c10",
    });
  });

  it("renders the owner movements and empty state", async () => {
    render(await renderPage());

    expect(screen.getByRole("heading", { level: 1, name: "Movements" })).toBeInTheDocument();
    expect(screen.getByText("No movements in December 2026")).toBeInTheDocument();
    expect(mocks.listMovements).toHaveBeenCalledWith("token-123", {
      date_from: "2026-12-01",
      date_to: "2026-12-31",
      type: "",
      category_id: "",
      account_id: "",
    });
    expect(mocks.listCategories).toHaveBeenCalledWith("token-123");
    expect(mocks.listAccounts).toHaveBeenCalledWith("token-123");
  });

  it("links to categories when the owner has no categories", async () => {
    mocks.listCategories.mockResolvedValue([]);

    render(await renderPage());

    expect(screen.getByText("No categories yet")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Create a category" })).toHaveAttribute(
      "href",
      "/categories",
    );
  });

  it("links to accounts when the owner has no accounts", async () => {
    mocks.listAccounts.mockResolvedValue([]);

    render(await renderPage());

    expect(screen.getByText("No accounts yet")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Manage accounts" }),
    ).toHaveAttribute("href", "/accounts");
  });

  it("redirects to login without a session and to expiry on 401", async () => {
    mocks.getSessionToken.mockResolvedValue(null);
    await expect(renderPage()).rejects.toThrow("NEXT_REDIRECT:/login");
    expect(mocks.listMovements).not.toHaveBeenCalled();

    mocks.getSessionToken.mockResolvedValue("token-123");
    mocks.listMovements.mockRejectedValueOnce(
      new ApiError("unauthorized", 401, "Unauthorized"),
    );
    await expect(renderPage()).rejects.toThrow(
      "NEXT_REDIRECT:/api/session/expired",
    );
  });

  it("shows forbidden, network, timeout and server errors distinctly", async () => {
    mocks.listMovements.mockRejectedValueOnce(
      new ApiError("forbidden", 403, "Forbidden"),
    );
    render(await renderPage());
    expect(screen.getByRole("alert")).toHaveTextContent("Access denied");
    cleanup();

    mocks.listMovements.mockRejectedValueOnce(
      new ApiError("network", null, "Could not reach the API"),
    );
    render(await renderPage());
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Could not reach the backend",
    );
    cleanup();

    mocks.listMovements.mockRejectedValueOnce(
      new ApiError("timeout", null, "timed out"),
    );
    render(await renderPage());
    expect(screen.getByRole("alert")).toHaveTextContent("The server took too long");
    cleanup();

    mocks.listMovements.mockRejectedValueOnce(
      new ApiError("http", 500, "failed"),
    );
    render(await renderPage());
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Could not load your movements. Try again later.",
    );
  });
});

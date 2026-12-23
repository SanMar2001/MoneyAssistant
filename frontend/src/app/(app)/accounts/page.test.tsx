import { cleanup, render, screen } from "@/test/english";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api/client";
import type { Account, AccountBalanceHistory } from "@/lib/api/types";

const mocks = vi.hoisted(() => ({
  getSessionToken: vi.fn(),
  listAccounts: vi.fn(),
  getAccountBalanceHistory: vi.fn(),
  redirect: vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  }),
  router: { replace: vi.fn(), refresh: vi.fn(), push: vi.fn() },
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
    getAccountBalanceHistory: mocks.getAccountBalanceHistory,
  };
});

import AccountsPage from "./page";

const cash: Account = {
  id: "a1",
  name: "Efectivo",
  is_default: true,
  opening_balance: "0.00",
  balance: "987.50",
};
const bank: Account = {
  id: "a2",
  name: "Bank",
  is_default: false,
  opening_balance: "-25.56",
  balance: "74.44",
};

function history(
  accountId: string,
  overrides: Partial<AccountBalanceHistory> = {},
): AccountBalanceHistory {
  return {
    account_id: accountId,
    currency: "COP",
    opening_balance: accountId === bank.id ? "-25.56" : "0.00",
    balance: accountId === bank.id ? "74.44" : "987.50",
    date_from: null,
    date_to: null,
    by_period: [
      {
        period: "2026-12",
        balance: accountId === bank.id ? "74.44" : "987.50",
      },
    ],
    ...overrides,
  };
}

async function renderPage(account?: string) {
  const element = await AccountsPage({
    searchParams: Promise.resolve(account ? { account } : {}),
  });
  render(element);
}

beforeEach(() => {
  mocks.getSessionToken.mockReset().mockResolvedValue("token-123");
  mocks.listAccounts.mockReset().mockResolvedValue([cash, bank]);
  mocks.getAccountBalanceHistory.mockReset().mockImplementation(
    (token: string, id: string) =>
      Promise.resolve(history(id === bank.id ? bank.id : cash.id)),
  );
  mocks.redirect.mockClear();
  mocks.router.replace.mockReset();
  mocks.router.refresh.mockReset();
  mocks.router.push.mockReset();
});

afterEach(cleanup);

describe("AccountsPage", () => {
  it("renders accounts with exact backend balances and default history", async () => {
    await renderPage();

    expect(
      screen.getByRole("heading", { level: 1, name: "Accounts" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Efectivo")).toBeInTheDocument();
    expect(screen.getByText("Default account")).toBeInTheDocument();
    expect(screen.getByText("Opening balance: 0,00 COP")).toBeInTheDocument();
    expect(screen.getByText("Current balance: 987,50 COP")).toBeInTheDocument();
    expect(screen.getByText("Opening balance: −25,56 COP")).toBeInTheDocument();
    expect(screen.getByText("Current balance: 74,44 COP")).toBeInTheDocument();

    expect(mocks.listAccounts).toHaveBeenCalledWith("token-123");
    expect(mocks.getAccountBalanceHistory).toHaveBeenCalledWith(
      "token-123",
      cash.id,
    );
    expect(screen.getByText("December 2026")).toBeInTheDocument();
    expect(screen.getAllByText("987,50 COP").length).toBeGreaterThan(0);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("loads history for the selected account query and falls back to the default", async () => {
    await renderPage(bank.id);

    expect(mocks.getAccountBalanceHistory).toHaveBeenCalledWith(
      "token-123",
      bank.id,
    );
    expect(screen.getByText("December 2026")).toBeInTheDocument();
    expect(screen.getAllByText("74,44 COP").length).toBeGreaterThan(0);
    cleanup();

    mocks.getAccountBalanceHistory.mockClear();
    await renderPage("not-an-account");

    expect(mocks.getAccountBalanceHistory).toHaveBeenCalledWith(
      "token-123",
      cash.id,
    );
  });

  it("shows an empty history state distinctly from errors", async () => {
    mocks.getAccountBalanceHistory.mockResolvedValueOnce(
      history(cash.id, { by_period: [] }),
    );

    await renderPage();

    expect(screen.getByText("No balance history yet")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows history errors without hiding the owner accounts", async () => {
    const cases = [
      [new ApiError("forbidden", 403, "Forbidden"), "permission", "Could not load"],
      [new ApiError("http", 404, "missing"), "no longer exists", "Could not load"],
      [new ApiError("network", null, "down"), "Could not reach the backend", "Could not load"],
      [new ApiError("timeout", null, "slow"), "took too long", "Could not load"],
      [new ApiError("http", 500, "failed"), "Try again later", "Could not load"],
    ] as const;

    for (const [error, description, title] of cases) {
      mocks.getAccountBalanceHistory.mockRejectedValueOnce(error);
      await renderPage();

      const alert = screen.getByRole("alert");
      expect(alert).toHaveTextContent(description);
      expect(alert).toHaveTextContent(title);
      expect(screen.getByText("Efectivo")).toBeInTheDocument();
      cleanup();
    }
  });

  it("redirects to expiry when loading history returns 401", async () => {
    mocks.getAccountBalanceHistory.mockRejectedValueOnce(
      new ApiError("unauthorized", 401, "Unauthorized"),
    );

    await expect(renderPage()).rejects.toThrow(
      "NEXT_REDIRECT:/api/session/expired",
    );
  });

  it("redirects to login without a session and to expiry on 401", async () => {
    mocks.getSessionToken.mockResolvedValue(null);
    await expect(AccountsPage({ searchParams: Promise.resolve({}) })).rejects.toThrow(
      "NEXT_REDIRECT:/login",
    );
    expect(mocks.listAccounts).not.toHaveBeenCalled();

    mocks.getSessionToken.mockResolvedValue("token-123");
    mocks.listAccounts.mockRejectedValueOnce(
      new ApiError("unauthorized", 401, "Unauthorized"),
    );
    await expect(
      AccountsPage({ searchParams: Promise.resolve({}) }),
    ).rejects.toThrow("NEXT_REDIRECT:/api/session/expired");
    expect(mocks.getAccountBalanceHistory).not.toHaveBeenCalled();
  });

  it("shows forbidden, network, timeout and server errors distinctly", async () => {
    mocks.listAccounts.mockRejectedValueOnce(
      new ApiError("forbidden", 403, "Forbidden"),
    );
    await renderPage();
    expect(screen.getByRole("alert")).toHaveTextContent("Access denied");
    cleanup();

    mocks.listAccounts.mockRejectedValueOnce(
      new ApiError("network", null, "Could not reach the API"),
    );
    await renderPage();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Could not reach the backend",
    );
    cleanup();

    mocks.listAccounts.mockRejectedValueOnce(
      new ApiError("timeout", null, "timed out"),
    );
    await renderPage();
    expect(screen.getByRole("alert")).toHaveTextContent("The server took too long");
    cleanup();

    mocks.listAccounts.mockRejectedValueOnce(
      new ApiError("http", 500, "failed"),
    );
    await renderPage();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Could not load your accounts. Try again later.",
    );
  });
});

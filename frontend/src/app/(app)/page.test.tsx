import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api/client";
import type { MovementSummary } from "@/lib/api/types";

const mocks = vi.hoisted(() => ({
  getSessionToken: vi.fn(),
  getDueRecurringMovements: vi.fn(),
  getMovementSummary: vi.fn(),
  listAccounts: vi.fn(),
  listBudgets: vi.fn(),
  listCategories: vi.fn(),
  redirect: vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  }),
}));

vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/lib/auth/session", () => ({
  getSessionToken: mocks.getSessionToken,
}));
vi.mock("@/lib/api/client", async () => {
  const actual =
    await vi.importActual<typeof import("@/lib/api/client")>("@/lib/api/client");
  return {
    ...actual,
    getDueRecurringMovements: mocks.getDueRecurringMovements,
    getMovementSummary: mocks.getMovementSummary,
    listAccounts: mocks.listAccounts,
    listBudgets: mocks.listBudgets,
    listCategories: mocks.listCategories,
  };
});

import Home from "./page";

function summary(overrides: Partial<MovementSummary> = {}): MovementSummary {
  return {
    currency: "COP",
    date_from: null,
    date_to: null,
    total_income: "0.00",
    total_expense: "0.00",
    balance: "0.00",
    by_category: [],
    by_period: [],
    ...overrides,
  };
}

const december = summary({
  date_from: "2026-12-01",
  date_to: "2026-12-31",
  total_income: "500000.00",
  total_expense: "20000.00",
  balance: "480000.00",
  by_category: [
    {
      category_id: "11111111-1111-1111-1111-111111111111",
      category_name: "Nómina",
      type: "income",
      total: "500000.00",
    },
    {
      category_id: "22222222-2222-2222-2222-222222222222",
      category_name: "Comida",
      type: "expense",
      total: "20000.00",
    },
  ],
  by_period: [
    {
      period: "2026-12",
      income: "500000.00",
      expense: "20000.00",
      balance: "480000.00",
    },
  ],
});

const november = summary({
  date_from: "2026-11-01",
  date_to: "2026-11-30",
  total_income: "450000.00",
  total_expense: "18000.00",
  balance: "432000.00",
  by_period: [
    {
      period: "2026-11",
      income: "450000.00",
      expense: "18000.00",
      balance: "432000.00",
    },
  ],
});

async function renderHome(month?: string) {
  const element = await Home({
    searchParams: Promise.resolve(month ? { month } : {}),
  });
  return render(element);
}

beforeEach(() => {
  mocks.getSessionToken.mockReset();
  mocks.getMovementSummary.mockReset();
  mocks.getDueRecurringMovements.mockReset().mockResolvedValue({ due_count: 0 });
  mocks.listAccounts.mockReset().mockResolvedValue([
    {
      id: "a1",
      name: "Efectivo",
      is_default: true,
      opening_balance: "0.00",
      balance: "1555455.10",
    },
    {
      id: "a2",
      name: "Tarjeta",
      is_default: false,
      opening_balance: "0.00",
      balance: "-200.05",
    },
  ]);
  mocks.listBudgets.mockReset().mockResolvedValue([]);
  mocks.listCategories.mockReset().mockResolvedValue([]);
  mocks.redirect.mockClear();
  mocks.getSessionToken.mockResolvedValue("token-123");
  mocks.getMovementSummary.mockImplementation(
    (_token: string, from: string) =>
      Promise.resolve(from.startsWith("2026-11") ? november : december),
  );
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("Home monthly summary", () => {
  it("renders totals, comparison and categories with exact COP formatting", async () => {
    await renderHome("2026-12");

    expect(
      screen.getByRole("heading", { level: 1, name: "Resumen financiero" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Diciembre de 2026")).toBeInTheDocument();

    const totals = screen.getByRole("region", {
      name: "Totales de diciembre de 2026",
    });
    expect(totals).toHaveTextContent("COP 480.000,00");
    expect(totals).toHaveTextContent("COP 500.000,00");
    expect(totals).toHaveTextContent("COP 20.000,00");

    const comparison = screen.getByRole("region", { name: "Comparación mensual" });
    expect(comparison).toHaveTextContent("Mes anterior: Noviembre de 2026");
    expect(comparison).toHaveTextContent("COP 450.000,00");
    expect(comparison).toHaveTextContent("COP 18.000,00");
    expect(comparison).toHaveTextContent("COP 432.000,00");

    expect(screen.getByText("Nómina")).toBeInTheDocument();
    expect(screen.getByText("Comida")).toBeInTheDocument();
    expect(screen.queryByText("No hay movimientos en diciembre de 2026")).not.toBeInTheDocument();
  });

  it("requests selected and previous month bounds and links adjacent months", async () => {
    await renderHome("2026-12");

    expect(mocks.getMovementSummary).toHaveBeenNthCalledWith(
      1,
      "token-123",
      "2026-12-01",
      "2026-12-31",
    );
    expect(mocks.getMovementSummary).toHaveBeenNthCalledWith(
      2,
      "token-123",
      "2026-11-01",
      "2026-11-30",
    );

    expect(
      screen.getByRole("link", { name: "Mes anterior: Noviembre de 2026" }),
    ).toHaveAttribute("href", "/?month=2026-11");
    expect(
      screen.getByRole("link", { name: "Mes siguiente: Enero de 2027" }),
    ).toHaveAttribute("href", "/?month=2027-01");
  });

  it("falls back to the current month for an invalid month query", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-17T12:00:00Z"));

    await renderHome("2026-13");

    expect(screen.getByText("Diciembre de 2026")).toBeInTheDocument();
    expect(mocks.getMovementSummary).toHaveBeenNthCalledWith(
      1,
      "token-123",
      "2026-12-01",
      "2026-12-31",
    );
  });

  it("uses the summary endpoint and never renders transfer rows on the dashboard", async () => {
    mocks.getMovementSummary.mockResolvedValue(
      summary({
        by_category: [
          {
            category_id: "c1",
            category_name: "Food",
            type: "expense",
            total: "10.00",
          },
          {
            category_id: "c2",
            category_name: "Bank transfer",
            type: "transfer",
            total: "50.00",
          },
        ],
        by_period: [
          {
            period: "2026-12",
            income: "0.00",
            expense: "10.00",
            balance: "-10.00",
          },
        ],
      }),
    );

    await renderHome("2026-12");

    expect(mocks.getMovementSummary).toHaveBeenNthCalledWith(
      1,
      "token-123",
      "2026-12-01",
      "2026-12-31",
    );
    expect(screen.getByText("Food")).toBeInTheDocument();
    expect(screen.queryByText("Bank transfer")).not.toBeInTheDocument();
  });

  it("shows the empty state distinctly from errors when there are no movements", async () => {
    mocks.getMovementSummary.mockResolvedValue(summary());

    await renderHome("2026-12");

    expect(
      screen.getByText("No hay movimientos en diciembre de 2026"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Movimientos" }),
    ).toHaveAttribute("href", "/movements");
    expect(
      screen.getByText("Aún no hay datos por categoría para este mes."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(
      screen.getByRole("region", { name: "Totales de diciembre de 2026" }),
    ).toHaveTextContent("COP 0,00");
  });

  it("redirects to login without a session and to expiry on 401", async () => {
    mocks.getSessionToken.mockResolvedValue(null);
    await expect(renderHome("2026-12")).rejects.toThrow("NEXT_REDIRECT:/login");
    expect(mocks.getMovementSummary).not.toHaveBeenCalled();

    mocks.getSessionToken.mockResolvedValue("token-123");
    mocks.getMovementSummary.mockRejectedValueOnce(
      new ApiError("unauthorized", 401, "Unauthorized"),
    );
    await expect(renderHome("2026-12")).rejects.toThrow(
      "NEXT_REDIRECT:/api/session/expired",
    );
  });

  it("shows the selected month's budgets with exact backend values", async () => {
    mocks.listCategories.mockResolvedValueOnce([
      {
        id: "22222222-2222-2222-2222-222222222222",
        name: "Comida",
      },
    ]);
    mocks.listBudgets.mockResolvedValueOnce([
      {
        id: "b1",
        category_id: "22222222-2222-2222-2222-222222222222",
        period: "2026-12",
        amount: "100000.00",
        spent: "20000.00",
        remaining: "80000.00",
        currency: "COP",
      },
    ]);

    await renderHome("2026-12");

    const budgets = screen.getByRole("region", {
      name: "Presupuestos del mes",
    });
    expect(budgets).toHaveTextContent("Comida");
    expect(budgets).toHaveTextContent("COP 100.000,00");
    expect(budgets).toHaveTextContent("COP 20.000,00");
    expect(budgets).toHaveTextContent("COP 80.000,00");
    expect(
      screen.getByRole("link", { name: "Administrar presupuestos" }),
    ).toHaveAttribute("href", "/budgets?month=2026-12");
    expect(mocks.listBudgets).toHaveBeenCalledWith("token-123", "2026-12");
    expect(mocks.listCategories).toHaveBeenCalledWith("token-123");
  });

  it("shows an empty budget message and keeps the summary if budgets fail", async () => {
    await renderHome("2026-12");
    expect(
      screen.getByText(
        "No hay presupuestos definidos para diciembre de 2026.",
      ),
    ).toBeInTheDocument();

    cleanup();
    mocks.listBudgets.mockRejectedValueOnce(
      new ApiError("network", null, "down"),
    );
    await renderHome("2026-12");

    const budgets = screen.getByRole("region", {
      name: "Presupuestos del mes",
    });
    expect(budgets).toHaveTextContent(
      "No se pudieron cargar los presupuestos",
    );
    expect(budgets).toHaveTextContent("No se pudo conectar con el backend");
    expect(
      screen.getByRole("region", { name: "Totales de diciembre de 2026" }),
    ).toHaveTextContent("COP 480.000,00");
  });

  it("shows each account's current balance as the backend returns it, without a total", async () => {
    await renderHome("2026-11");

    const balances = screen.getByRole("region", { name: "Saldos actuales" });
    expect(balances).toHaveTextContent("No dependen del mes elegido.");
    expect(
      within(balances)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual(["EfectivoCOP 1.555.455,10", "Tarjeta−COP 200,05"]);
    expect(balances).not.toHaveTextContent("1.555.255,05");
    expect(
      screen.getByRole("link", { name: "Registrar un movimiento" }),
    ).toHaveAttribute("href", "/movements");
  });

  it("keeps the summary and budgets if accounts fail", async () => {
    mocks.listAccounts.mockRejectedValueOnce(
      new ApiError("http", 500, "failed"),
    );
    await renderHome("2026-12");

    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(
      screen.getByRole("region", { name: "Saldos actuales" }),
    ).toHaveTextContent("No se pudieron cargar los saldos");
    expect(
      screen.getByRole("region", { name: "Totales de diciembre de 2026" }),
    ).toHaveTextContent("COP 480.000,00");
    expect(
      screen.getByText("No hay presupuestos definidos para diciembre de 2026."),
    ).toBeInTheDocument();
  });

  it("announces due recurring movements only when there are some", async () => {
    await renderHome("2026-12");
    expect(screen.queryByText(/recurrentes? pendientes?/)).not.toBeInTheDocument();
    cleanup();

    mocks.getDueRecurringMovements.mockResolvedValueOnce({ due_count: 1 });
    await renderHome("2026-12");
    expect(
      screen.getByRole("region", {
        name: "Hay 1 movimiento recurrente pendiente",
      }),
    ).toBeInTheDocument();
    cleanup();

    mocks.getDueRecurringMovements.mockResolvedValueOnce({ due_count: 3 });
    await renderHome("2026-12");
    const notice = screen.getByRole("region", {
      name: "Hay 3 movimientos recurrentes pendientes",
    });
    expect(
      within(notice).getByRole("link", { name: "Revisar y generar" }),
    ).toHaveAttribute("href", "/recurring-movements");
  });

  it("keeps the rest of the page if the due count fails", async () => {
    mocks.getDueRecurringMovements.mockRejectedValueOnce(
      new ApiError("http", 500, "failed"),
    );
    await renderHome("2026-12");

    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(screen.getByRole("alert")).toHaveTextContent(
      "No se pudieron consultar los recurrentes",
    );
    expect(
      screen.getByRole("region", { name: "Totales de diciembre de 2026" }),
    ).toHaveTextContent("COP 480.000,00");
    expect(
      screen.getByRole("region", { name: "Saldos actuales" }),
    ).toHaveTextContent("Efectivo");
  });

  it.each([
    ["due recurring movements", mocks.getDueRecurringMovements],
    ["accounts", mocks.listAccounts],
    ["budgets", mocks.listBudgets],
  ])("redirects to expiry when %s return 401", async (_name, load) => {
    load.mockRejectedValueOnce(
      new ApiError("unauthorized", 401, "Unauthorized"),
    );

    await expect(renderHome("2026-12")).rejects.toThrow(
      "NEXT_REDIRECT:/api/session/expired",
    );
  });

  it("shows forbidden, network, timeout and server errors distinctly", async () => {
    mocks.getMovementSummary.mockRejectedValueOnce(
      new ApiError("forbidden", 403, "Forbidden"),
    );
    await renderHome("2026-12");
    expect(screen.getByRole("alert")).toHaveTextContent("Acceso denegado");
    expect(screen.getByRole("alert")).toHaveTextContent("(403)");
    cleanup();

    mocks.getMovementSummary.mockRejectedValueOnce(
      new ApiError("network", null, "Could not reach the API"),
    );
    await renderHome("2026-12");
    expect(screen.getByRole("alert")).toHaveTextContent(
      "No se pudo conectar con el backend",
    );
    cleanup();

    mocks.getMovementSummary.mockRejectedValueOnce(
      new ApiError("timeout", null, "The API request timed out"),
    );
    await renderHome("2026-12");
    expect(screen.getByRole("alert")).toHaveTextContent(
      "El servidor tardó demasiado en responder",
    );
    cleanup();

    mocks.getMovementSummary.mockRejectedValueOnce(
      new ApiError("http", 500, "API request failed with status 500"),
    );
    await renderHome("2026-12");
    expect(screen.getByRole("alert")).toHaveTextContent(
      "No se pudo cargar el resumen. Inténtalo de nuevo más tarde.",
    );
  });
});

import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@/test/english";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type {
  Account,
  Category,
  RecurringMovement,
} from "@/lib/api/types";

import { RecurringMovementsManager } from "./recurring-movements-manager";

const navigation = vi.hoisted(() => ({
  refresh: vi.fn(),
  replace: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => navigation,
}));

const food: Category = { id: "c1", name: "Food" };
const travel: Category = { id: "c2", name: "Travel" };
const cash: Account = {
  id: "a1",
  name: "Efectivo",
  is_default: true,
  opening_balance: "0.00",
  balance: "0.00",
};
const bank: Account = {
  id: "a2",
  name: "Bank",
  is_default: false,
  opening_balance: "0.00",
  balance: "0.00",
};
const rent: RecurringMovement = {
  id: "t1",
  type: "expense",
  category_id: food.id,
  account_id: bank.id,
  amount: "50.00",
  description: "Rent",
  start_date: "2026-12-31",
  end_date: null,
};

function renderManager({
  accounts = [cash, bank],
  categories = [food, travel],
  defaultDate = "2026-12-31",
  recurringMovements = [rent],
}: {
  accounts?: Account[];
  categories?: Category[];
  defaultDate?: string;
  recurringMovements?: RecurringMovement[];
} = {}) {
  render(
    <RecurringMovementsManager
      accounts={accounts}
      categories={categories}
      defaultDate={defaultDate}
      recurringMovements={recurringMovements}
    />,
  );
}

describe("RecurringMovementsManager", () => {
  beforeEach(() => {
    navigation.refresh.mockReset();
    navigation.replace.mockReset();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("renders recurring templates and the empty state", () => {
    renderManager();
    expect(screen.getByText("Expense · Food")).toBeInTheDocument();
    expect(screen.getByText("Bank · 50,00 COP")).toBeInTheDocument();
    expect(
      screen.getByText("Monthly · Starts December 31, 2026 · No end date"),
    ).toBeInTheDocument();
    expect(screen.getByText("Rent")).toBeInTheDocument();
    cleanup();

    renderManager({
      recurringMovements: [
        { ...rent, id: "t2", type: "income", end_date: "2027-03-31" },
      ],
    });
    expect(screen.getByText("Income · Food")).toBeInTheDocument();
    expect(
      screen.getByText("Monthly · Starts December 31, 2026 · Ends March 31, 2027"),
    ).toBeInTheDocument();
    cleanup();

    renderManager({ recurringMovements: [] });
    expect(screen.getByText("No recurring movements yet")).toBeInTheDocument();
  });

  it("links to categories or accounts when prerequisites are missing", () => {
    renderManager({ categories: [] });
    expect(screen.getByText("No categories yet")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Create a category" }),
    ).toHaveAttribute("href", "/categories");
    cleanup();

    renderManager({ accounts: [] });
    expect(screen.getByText("No accounts yet")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Manage accounts" }),
    ).toHaveAttribute("href", "/accounts");
  });

  it("validates amount, dates and description locally", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    renderManager();

    fireEvent.change(screen.getByLabelText("Start date"), {
      target: { value: "" },
    });
    fireEvent.change(screen.getByLabelText("End date (optional)"), {
      target: { value: "2026-12-30" },
    });
    fireEvent.change(screen.getByLabelText("Description (optional)"), {
      target: { value: "a".repeat(256) },
    });
    fireEvent.change(screen.getByLabelText("Amount"), {
      target: { value: "1.234" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Add recurring movement" }),
    );
    expect(screen.getByText("Choose a start date.")).toBeInTheDocument();
    expect(screen.getByText("Use at most 2 decimal places.")).toBeInTheDocument();
    expect(
      screen.getByText("Use at most 255 characters."),
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Start date"), {
      target: { value: "2026-12-31" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Add recurring movement" }),
    );
    expect(
      screen.getByText("End date must be on or after the start date."),
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("End date (optional)"), {
      target: { value: "" },
    });
    for (const [value, message] of [
      ["", "Enter an amount."],
      ["-1", "Enter an amount greater than 0."],
      ["0", "Enter an amount greater than 0."],
      ["1.2.3", "Use digits with up to 2 decimals, for example 12.50."],
    ] as const) {
      fireEvent.change(screen.getByLabelText("Amount"), {
        target: { value },
      });
      fireEvent.click(
        screen.getByRole("button", { name: "Add recurring movement" }),
      );
      expect(screen.getByText(message)).toBeInTheDocument();
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("creates a monthly template with trimmed values and refreshes", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        Response.json({ recurring_movement: rent }, { status: 201 }),
      );
    vi.stubGlobal("fetch", fetchMock);
    renderManager();

    fireEvent.change(screen.getByLabelText("Type"), {
      target: { value: "income" },
    });
    fireEvent.change(screen.getByLabelText("Category"), {
      target: { value: travel.id },
    });
    fireEvent.change(screen.getByLabelText("Account"), {
      target: { value: bank.id },
    });
    fireEvent.change(screen.getByLabelText("Amount"), {
      target: { value: " 1234.50 " },
    });
    fireEvent.change(screen.getByLabelText("Start date"), {
      target: { value: "2026-11-15" },
    });
    fireEvent.change(screen.getByLabelText("End date (optional)"), {
      target: { value: "2027-01-31" },
    });
    fireEvent.change(screen.getByLabelText("Description (optional)"), {
      target: { value: " Salary " },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Add recurring movement" }),
    );

    await waitFor(() => expect(navigation.refresh).toHaveBeenCalledOnce());
    const expected = {
      type: "income",
      category_id: travel.id,
      account_id: bank.id,
      amount: "1234.50",
      description: "Salary",
      end_date: "2027-01-31",
      start_date: "2026-11-15",
    };
    expect(fetchMock).toHaveBeenCalledWith("/api/recurring-movements", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(expected),
    });
    expect(typeof JSON.parse(fetchMock.mock.calls[0][1].body).amount).toBe(
      "string",
    );
    expect(screen.getByLabelText("Amount")).toHaveValue("");
    expect(screen.getByLabelText("Description (optional)")).toHaveValue("");
    expect(screen.getByLabelText("Start date")).toHaveValue("2026-12-31");
  });

  it("sends null for blank optional description and end date", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        Response.json({ recurring_movement: rent }, { status: 201 }),
      );
    vi.stubGlobal("fetch", fetchMock);
    renderManager();

    fireEvent.change(screen.getByLabelText("Amount"), {
      target: { value: "10.00" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Add recurring movement" }),
    );
    await waitFor(() => expect(navigation.refresh).toHaveBeenCalledOnce());
    expect(
      JSON.parse(fetchMock.mock.calls[0][1].body as string),
    ).toMatchObject({
      type: "income",
      amount: "10.00",
      description: null,
      end_date: null,
    });
  });

  it("edits only mutable fields and can cancel", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(Response.json({ recurring_movement: rent }));
    vi.stubGlobal("fetch", fetchMock);
    renderManager();

    fireEvent.click(
      screen.getByRole("button", {
        name: "Edit Expense for Food starting December 31, 2026",
      }),
    );
    expect(
      screen.getByRole("heading", { name: "Edit recurring movement" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Type")).toBeDisabled();
    expect(screen.getByLabelText("Start date")).toBeDisabled();
    expect(screen.getByLabelText("Amount")).toHaveValue("50.00");
    expect(screen.getByLabelText("Account")).toHaveValue(bank.id);
    expect(screen.getByLabelText("Description (optional)")).toHaveValue("Rent");

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(
      screen.getByRole("heading", { name: "New recurring movement" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Amount")).toHaveValue("");

    fireEvent.click(
      screen.getByRole("button", {
        name: "Edit Expense for Food starting December 31, 2026",
      }),
    );
    fireEvent.change(screen.getByLabelText("Category"), {
      target: { value: travel.id },
    });
    fireEvent.change(screen.getByLabelText("Account"), {
      target: { value: cash.id },
    });
    fireEvent.change(screen.getByLabelText("Amount"), {
      target: { value: " 55.00 " },
    });
    fireEvent.change(screen.getByLabelText("End date (optional)"), {
      target: { value: "2027-03-31" },
    });
    fireEvent.change(screen.getByLabelText("Description (optional)"), {
      target: { value: "   " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => expect(navigation.refresh).toHaveBeenCalledOnce());
    const body = JSON.parse(fetchMock.mock.calls[0][1].body as string);
    expect(fetchMock).toHaveBeenCalledWith(`/api/recurring-movements/${rent.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        category_id: travel.id,
        account_id: cash.id,
        amount: "55.00",
        description: null,
        end_date: "2027-03-31",
      }),
    });
    expect(body).not.toHaveProperty("type");
    expect(body).not.toHaveProperty("start_date");
    expect(
      screen.getByRole("heading", { name: "New recurring movement" }),
    ).toBeInTheDocument();
  });

  it("reports validation errors and does not refresh", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        Response.json({ error: "invalid_recurring" }, { status: 422 }),
      ),
    );
    renderManager();
    fireEvent.change(screen.getByLabelText("Amount"), {
      target: { value: "50.00" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Add recurring movement" }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The server rejected the recurring movement.",
    );
    expect(navigation.refresh).not.toHaveBeenCalled();
  });

  it("requires confirmation before deactivating and can be cancelled", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    renderManager();

    fireEvent.click(
      screen.getByRole("button", {
        name: "Deactivate Expense for Food starting December 31, 2026",
      }),
    );
    expect(
      screen.getByText(/Deactivate this recurring template\?/),
    ).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Keep template" }));
    expect(
      screen.queryByText(/Deactivate this recurring template\?/),
    ).not.toBeInTheDocument();
  });

  it("keeps editing when deactivate is pressed, so saving never creates a duplicate", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue({ ok: true, status: 200, json: async () => ({}) });
    vi.stubGlobal("fetch", fetchMock);
    renderManager();
    fireEvent.click(screen.getByRole("button", { name: /^Edit / }));
    fireEvent.click(screen.getByRole("button", { name: /^Deactivate / }));
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => expect(navigation.refresh).toHaveBeenCalled());
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/recurring-movements/t1",
      expect.objectContaining({ method: "PATCH" }),
    );
  });

  it("deactivates over DELETE and reports missing/network failures", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);
    renderManager();

    fireEvent.click(
      screen.getByRole("button", {
        name: "Deactivate Expense for Food starting December 31, 2026",
      }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Yes, deactivate" }),
    );
    await waitFor(() => expect(navigation.refresh).toHaveBeenCalledOnce());
    expect(fetchMock).toHaveBeenCalledWith(`/api/recurring-movements/${rent.id}`, {
      method: "DELETE",
    });
    cleanup();

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        Response.json({ error: "not_found" }, { status: 404 }),
      ),
    );
    renderManager();
    fireEvent.click(
      screen.getByRole("button", {
        name: "Deactivate Expense for Food starting December 31, 2026",
      }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Yes, deactivate" }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "That recurring movement no longer exists.",
    );
    cleanup();

    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("down")));
    renderManager();
    fireEvent.change(screen.getByLabelText("Amount"), {
      target: { value: "50.00" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Add recurring movement" }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Could not reach the server",
    );
  });

  it("generates due movements explicitly and reports the count", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      Response.json({
        generation: { generated_count: 2, movements: [] },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    renderManager();

    fireEvent.click(
      screen.getByRole("button", { name: "Generate due movements" }),
    );

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Generated 2 movements.",
    );
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/recurring-movements/generate",
      { method: "POST" },
    );
    expect(navigation.refresh).toHaveBeenCalledOnce();
    cleanup();

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        Response.json({ generation: { generated_count: 0, movements: [] } }),
      ),
    );
    renderManager({ recurringMovements: [] });
    fireEvent.click(
      screen.getByRole("button", { name: "Generate due movements" }),
    );
    expect(await screen.findByRole("status")).toHaveTextContent(
      "No movements were due.",
    );
  });

  it("shows generation failures and redirects to session expiry on 401", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        Response.json({ error: "upstream_unavailable" }, { status: 502 }),
      ),
    );
    renderManager();
    fireEvent.click(
      screen.getByRole("button", { name: "Generate due movements" }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The server is unavailable.",
    );
    cleanup();

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        Response.json({ error: "unauthorized" }, { status: 401 }),
      ),
    );
    renderManager();
    fireEvent.click(
      screen.getByRole("button", { name: "Generate due movements" }),
    );
    await waitFor(() => {
      expect(navigation.replace).toHaveBeenCalledWith("/api/session/expired");
    });
  });
});

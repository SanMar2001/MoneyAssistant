import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Account, Category, Movement } from "@/lib/api/types";

import { MovementsManager } from "./movements-manager";

const navigation = vi.hoisted(() => ({
  refresh: vi.fn(),
  replace: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => navigation,
}));

const food: Category = { id: "cat-food", name: "Food" };
const salary: Category = { id: "cat-salary", name: "Salary" };
const cash: Account = { id: "cash-account", name: "Efectivo", is_default: true };

const expense: Movement = {
  id: "mov-1",
  type: "expense",
  category_id: food.id,
  account_id: cash.id,
  description: "Lunch",
  amount: "12.50",
  currency: "COP",
  occurred_at: "2026-12-10",
  created_at: "2026-12-10T12:00:00Z",
};

const income: Movement = {
  id: "mov-2",
  type: "income",
  category_id: salary.id,
  account_id: cash.id,
  description: null,
  amount: "1000.00",
  currency: "COP",
  occurred_at: "2026-12-14",
  created_at: "2026-12-14T09:00:00Z",
};

const DEFAULT_DATE = "2026-12-14";

function renderManager({
  categories = [food, salary],
  movements = [expense, income],
}: {
  categories?: Category[];
  movements?: Movement[];
} = {}) {
  render(
    <MovementsManager
      accounts={[cash]}
      categories={categories}
      defaultDate={DEFAULT_DATE}
      movements={movements}
    />,
  );
}

function submitCreate(amount: string) {
  fireEvent.change(screen.getByLabelText("Amount"), {
    target: { value: amount },
  });
  fireEvent.click(screen.getByRole("button", { name: "Add movement" }));
}

describe("MovementsManager", () => {
  beforeEach(() => {
    navigation.refresh.mockReset();
    navigation.replace.mockReset();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("shows a distinct empty state when there are no movements", () => {
    renderManager({ movements: [] });

    expect(screen.getByText("No movements yet")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add movement" })).toBeInTheDocument();
  });

  it("links to categories when the owner has no categories", () => {
    renderManager({ categories: [], movements: [] });

    expect(screen.getByText("No categories yet")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Create a category" })).toHaveAttribute(
      "href",
      "/categories",
    );
    expect(
      screen.queryByRole("button", { name: "Add movement" }),
    ).not.toBeInTheDocument();
  });

  it("renders the backend values without recalculating money", () => {
    renderManager();

    expect(screen.getByText("Expense · Food")).toBeInTheDocument();
    expect(screen.getByText("12.50 COP")).toBeInTheDocument();
    expect(screen.getByText("Income · Salary")).toBeInTheDocument();
    expect(screen.getByText("1000.00 COP")).toBeInTheDocument();
  });

  it.each([
    ["", "Enter an amount."],
    ["0", "Enter an amount greater than 0."],
    ["-1.00", "Enter an amount greater than 0."],
    ["1.234", "Use at most 2 decimal places."],
    ["abc", "Use digits with up to 2 decimals, for example 12.50."],
  ])("rejects the invalid amount %s locally", (amount, message) => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    renderManager();
    submitCreate(amount);

    expect(screen.getByRole("alert")).toHaveTextContent(message);
    expect(screen.getByLabelText("Amount")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("requires a date", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    renderManager();
    fireEvent.change(screen.getByLabelText("Amount"), {
      target: { value: "12.50" },
    });
    fireEvent.change(screen.getByLabelText("Date"), {
      target: { value: "" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add movement" }));

    expect(screen.getByRole("alert")).toHaveTextContent("Choose a date.");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects descriptions longer than 255 characters locally", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    renderManager();
    fireEvent.change(screen.getByLabelText("Description (optional)"), {
      target: { value: "a".repeat(256) },
    });
    submitCreate("12.50");

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Use at most 255 characters.",
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("creates a movement with the exact amount string", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      Response.json({ movement: expense }, { status: 201 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    renderManager({ movements: [] });
    fireEvent.change(screen.getByLabelText("Description (optional)"), {
      target: { value: "  Lunch  " },
    });
    submitCreate(" 12.50 ");

    await waitFor(() => {
      expect(navigation.refresh).toHaveBeenCalledOnce();
    });

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/movements");
    expect(init.method).toBe("POST");
    const body = JSON.parse(init.body as string);
    expect(body).toEqual({
      type: "income",
      category_id: food.id,
      account_id: cash.id,
      amount: "12.50",
      occurred_at: DEFAULT_DATE,
      description: "Lunch",
    });
    expect(typeof body.amount).toBe("string");
    expect(screen.getByLabelText("Amount")).toHaveValue("");
  });

  it("creates an additional account through the same-origin route", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      Response.json({ account: { id: "bank-1", name: "Bank", is_default: false } }, { status: 201 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    renderManager({ movements: [] });
    fireEvent.change(screen.getByLabelText("New account"), {
      target: { value: "  Bank  " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add account" }));

    await waitFor(() => expect(navigation.refresh).toHaveBeenCalledOnce());
    expect(fetchMock).toHaveBeenCalledWith("/api/accounts", expect.objectContaining({
      method: "POST",
      body: JSON.stringify({ name: "Bank" }),
    }));
  });

  it("edits a movement, focusing the first field", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(Response.json({ movement: { ...expense, amount: "99.99" } }));
    vi.stubGlobal("fetch", fetchMock);

    renderManager();
    fireEvent.click(
      screen.getByRole("button", {
        name: "Edit Food 12.50 on 2026-12-10",
      }),
    );

    expect(screen.getByText("Edit movement")).toBeInTheDocument();
    expect(screen.getByLabelText("Type")).toHaveFocus();
    expect(screen.getByLabelText("Type")).toHaveValue("expense");

    fireEvent.change(screen.getByLabelText("Amount"), {
      target: { value: "99.99" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => {
      expect(navigation.refresh).toHaveBeenCalledOnce();
    });

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/movements/mov-1");
    expect(init.method).toBe("PATCH");
    expect(JSON.parse(init.body as string).amount).toBe("99.99");
    expect(screen.getByText("New movement")).toBeInTheDocument();
    expect(screen.getByLabelText("Amount")).toHaveValue("");
  });

  it("cancels editing and clears the form", () => {
    renderManager();
    fireEvent.click(
      screen.getByRole("button", {
        name: "Edit Food 12.50 on 2026-12-10",
      }),
    );
    fireEvent.change(screen.getByLabelText("Amount"), {
      target: { value: "42.00" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(screen.getByText("New movement")).toBeInTheDocument();
    expect(screen.getByLabelText("Amount")).toHaveValue("");
    expect(screen.getByLabelText("Date")).toHaveValue(DEFAULT_DATE);
  });

  it("requires confirmation before deleting and can be cancelled", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    renderManager();
    fireEvent.click(
      screen.getByRole("button", {
        name: "Delete Food 12.50 on 2026-12-10",
      }),
    );

    expect(
      screen.getByText(/Delete this movement of 12.50 COP in Food/),
    ).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Keep movement" }));
    expect(screen.queryByText(/Delete this movement/)).not.toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("deletes after confirmation", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);

    renderManager();
    fireEvent.click(
      screen.getByRole("button", {
        name: "Delete Food 12.50 on 2026-12-10",
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Yes, delete" }));

    await waitFor(() => {
      expect(navigation.refresh).toHaveBeenCalledOnce();
    });
    expect(fetchMock).toHaveBeenCalledWith("/api/movements/mov-1", {
      method: "DELETE",
    });
  });

  it("redirects to the expired-session route on 401", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        Response.json({ error: "unauthorized" }, { status: 401 }),
      ),
    );

    renderManager();
    submitCreate("12.50");

    await waitFor(() => {
      expect(navigation.replace).toHaveBeenCalledWith("/api/session/expired");
    });
  });

  it("shows backend validation and authorization errors", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        Response.json({ error: "invalid_movement" }, { status: 422 }),
      ),
    );

    renderManager();
    submitCreate("12.50");

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The server rejected the movement",
    );

    cleanup();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        Response.json({ error: "forbidden" }, { status: 403 }),
      ),
    );
    renderManager();
    submitCreate("12.50");

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "do not have permission",
    );
  });

  it("shows a 404 on delete and a network failure", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        Response.json({ error: "not_found" }, { status: 404 }),
      ),
    );

    renderManager();
    fireEvent.click(
      screen.getByRole("button", {
        name: "Delete Food 12.50 on 2026-12-10",
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Yes, delete" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "That movement no longer exists.",
    );

    cleanup();
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("down")));
    renderManager();
    submitCreate("12.50");

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Could not reach the server",
    );
  });

  it("filters by type, category and inclusive dates", () => {
    renderManager();

    fireEvent.change(screen.getByLabelText("Filter by type"), {
      target: { value: "expense" },
    });
    expect(screen.getByText("Expense · Food")).toBeInTheDocument();
    expect(screen.queryByText("Income · Salary")).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Filter by type"), {
      target: { value: "" },
    });
    fireEvent.change(screen.getByLabelText("Filter by category"), {
      target: { value: food.id },
    });
    expect(screen.getByText("Expense · Food")).toBeInTheDocument();
    expect(screen.queryByText("Income · Salary")).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Filter by category"), {
      target: { value: "" },
    });
    fireEvent.change(screen.getByLabelText("From date"), {
      target: { value: "2026-12-14" },
    });
    expect(screen.queryByText("Expense · Food")).not.toBeInTheDocument();
    expect(screen.getByText("Income · Salary")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("To date"), {
      target: { value: "2026-12-10" },
    });
    fireEvent.change(screen.getByLabelText("From date"), {
      target: { value: "2026-12-10" },
    });
    expect(screen.getByText("Expense · Food")).toBeInTheDocument();
    expect(screen.queryByText("Income · Salary")).not.toBeInTheDocument();
  });

  it("distinguishes no filter results from an empty list and clears filters", () => {
    renderManager();
    fireEvent.change(screen.getByLabelText("From date"), {
      target: { value: "2027-01-01" },
    });

    expect(
      screen.getByText("No movements match these filters"),
    ).toBeInTheDocument();
    expect(screen.queryByText("No movements yet")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));

    expect(screen.getByText("Expense · Food")).toBeInTheDocument();
    expect(screen.getByText("Income · Salary")).toBeInTheDocument();
  });
});

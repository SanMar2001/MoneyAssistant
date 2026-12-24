import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@/test/english";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Budget, Category } from "@/lib/api/types";

import { BudgetsManager } from "./budgets-manager";

const navigation = vi.hoisted(() => ({
  push: vi.fn(),
  refresh: vi.fn(),
  replace: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => navigation,
}));

const food: Category = { id: "c1", name: "Food" };
const travel: Category = { id: "c2", name: "Travel" };
const budget: Budget = {
  id: "b1",
  category_id: food.id,
  period: "2026-12",
  amount: "100.00",
  spent: "25.50",
  remaining: "74.50",
  currency: "COP",
};

function renderManager({
  budgets = [budget],
  categories = [food, travel],
  month = "2026-12",
}: {
  budgets?: Budget[];
  categories?: Category[];
  month?: string;
} = {}) {
  render(
    <BudgetsManager
      budgets={budgets}
      categories={categories}
      month={month}
    />,
  );
}

describe("BudgetsManager", () => {
  beforeEach(() => {
    navigation.push.mockReset();
    navigation.refresh.mockReset();
    navigation.replace.mockReset();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("shows backend-derived budget progress and an empty state", () => {
    renderManager();
    expect(screen.getByText("Food · December 2026")).toBeInTheDocument();
    expect(screen.getByText("Budget: 100,00 COP")).toBeInTheDocument();
    expect(screen.getByText("Spent: 25,50 COP")).toBeInTheDocument();
    expect(screen.getByText("Remaining: 74,50 COP")).toBeInTheDocument();
    cleanup();

    renderManager({ budgets: [] });
    expect(screen.getByText("No budgets in December 2026")).toBeInTheDocument();
  });

  it("links to categories when there are none", () => {
    renderManager({ budgets: [], categories: [] });
    expect(screen.getByText("No categories yet")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Create a category" }),
    ).toHaveAttribute("href", "/categories");
  });

  it("validates the month and positive exact amount locally", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    renderManager();

    fireEvent.change(screen.getByLabelText("Month"), {
      target: { value: "2026-13" },
    });
    fireEvent.change(screen.getByLabelText("Amount"), {
      target: { value: "1.234" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add budget" }));
    expect(screen.getByText("Choose a month.")).toBeInTheDocument();
    expect(screen.getByText("Use at most 2 decimal places.")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Month"), {
      target: { value: "0000-01" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add budget" }));
    expect(screen.getByText("Choose a month.")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Month"), {
      target: { value: "2026-12" },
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
      fireEvent.click(screen.getByRole("button", { name: "Add budget" }));
      expect(screen.getByText(message)).toBeInTheDocument();
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("creates a budget with an exact amount string and shows its month", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(Response.json({ budget }, { status: 201 }));
    vi.stubGlobal("fetch", fetchMock);
    renderManager();

    fireEvent.change(screen.getByLabelText("Category"), {
      target: { value: travel.id },
    });
    fireEvent.change(screen.getByLabelText("Month"), {
      target: { value: "2026-11" },
    });
    fireEvent.change(screen.getByLabelText("Amount"), {
      target: { value: " 100.00 " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add budget" }));

    await waitFor(() =>
      expect(navigation.push).toHaveBeenCalledExactlyOnceWith(
        "/budgets?month=2026-11",
      ),
    );
    expect(fetchMock).toHaveBeenCalledWith("/api/budgets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        category_id: travel.id,
        period: "2026-11",
        amount: "100.00",
      }),
    });
    expect(typeof JSON.parse(fetchMock.mock.calls[0][1].body).amount).toBe(
      "string",
    );
    expect(screen.getByLabelText("Amount")).toHaveValue("");
    expect(screen.getByLabelText("Month")).toHaveValue("2026-12");
    expect(screen.getByLabelText("Category")).toHaveValue(food.id);
  });

  it("reports duplicate 409 and generic failures without refreshing", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        Response.json({ error: "duplicate_budget" }, { status: 409 }),
      ),
    );
    renderManager();
    fireEvent.change(screen.getByLabelText("Amount"), {
      target: { value: "100.00" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add budget" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "A budget already exists for this category and month.",
    );
    expect(navigation.refresh).not.toHaveBeenCalled();
    cleanup();

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        Response.json({ error: "invalid_budget" }, { status: 422 }),
      ),
    );
    renderManager();
    fireEvent.change(screen.getByLabelText("Amount"), {
      target: { value: "100.00" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add budget" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Check the category, month, and amount.",
    );
  });

  it("edits a budget, supports cancel and sends a PATCH", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(Response.json({ budget }));
    vi.stubGlobal("fetch", fetchMock);
    renderManager();

    fireEvent.click(
      screen.getByRole("button", { name: "Edit budget for Food in December 2026" }),
    );
    expect(screen.getByRole("heading", { name: "Edit budget" })).toBeInTheDocument();
    expect(screen.getByLabelText("Amount")).toHaveValue("100.00");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(
      screen.getByRole("heading", { name: "New budget" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Amount")).toHaveValue("");

    fireEvent.click(
      screen.getByRole("button", { name: "Edit budget for Food in December 2026" }),
    );
    fireEvent.change(screen.getByLabelText("Amount"), {
      target: { value: " 120.00 " },
    });
    fireEvent.change(screen.getByLabelText("Month"), {
      target: { value: "2027-01" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() =>
      expect(navigation.push).toHaveBeenCalledExactlyOnceWith(
        "/budgets?month=2027-01",
      ),
    );
    expect(fetchMock).toHaveBeenCalledWith(`/api/budgets/${budget.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        category_id: food.id,
        period: "2027-01",
        amount: "120.00",
      }),
    });
    expect(
      screen.getByRole("heading", { name: "New budget" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Amount")).toHaveValue("");
  });

  it("requires confirmation before deleting and can be cancelled", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    renderManager();

    fireEvent.click(
      screen.getByRole("button", { name: "Delete budget for Food in December 2026" }),
    );
    expect(
      screen.getByText(
        "Delete the budget for Food in December 2026? Recorded movements will not be changed.",
      ),
    ).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Keep budget" }));
    expect(
      screen.queryByText(/Delete the budget for Food in December 2026\?/),
    ).not.toBeInTheDocument();
  });

  it("keeps editing when delete is pressed, so saving never creates a duplicate", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue({ ok: true, status: 200, json: async () => ({}) });
    vi.stubGlobal("fetch", fetchMock);
    renderManager();
    fireEvent.click(screen.getByRole("button", { name: /^Edit budget/ }));
    fireEvent.click(screen.getByRole("button", { name: /^Delete budget/ }));
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => expect(navigation.refresh).toHaveBeenCalled());
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/budgets/b1",
      expect.objectContaining({ method: "PATCH" }),
    );
  });

  it("clears the form when the budget being edited is deleted", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({}) }),
    );
    renderManager();
    fireEvent.click(screen.getByRole("button", { name: /^Edit budget/ }));
    fireEvent.click(screen.getByRole("button", { name: /^Delete budget/ }));
    fireEvent.click(screen.getByRole("button", { name: "Yes, delete" }));

    expect(
      await screen.findByRole("button", { name: "Add budget" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Amount")).toHaveValue("");
  });

  it("deletes after confirmation and reports 404/network failures", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);
    renderManager();

    fireEvent.click(
      screen.getByRole("button", { name: "Delete budget for Food in December 2026" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Yes, delete" }));
    await waitFor(() => expect(navigation.refresh).toHaveBeenCalledOnce());
    expect(fetchMock).toHaveBeenCalledWith(`/api/budgets/${budget.id}`, {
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
      screen.getByRole("button", { name: "Delete budget for Food in December 2026" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Yes, delete" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "That budget no longer exists.",
    );
    cleanup();

    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("down")));
    renderManager();
    fireEvent.change(screen.getByLabelText("Amount"), {
      target: { value: "100.00" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add budget" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Could not reach the server",
    );
  });

  it("redirects to session expiry on 401", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        Response.json({ error: "unauthorized" }, { status: 401 }),
      ),
    );
    renderManager();
    fireEvent.change(screen.getByLabelText("Amount"), {
      target: { value: "100.00" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add budget" }));
    await waitFor(() => {
      expect(navigation.replace).toHaveBeenCalledWith("/api/session/expired");
    });
  });
});

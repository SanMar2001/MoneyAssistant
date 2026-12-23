import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@/test/english";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Account, AccountBalanceHistory } from "@/lib/api/types";

import { AccountsManager } from "./accounts-manager";

const navigation = vi.hoisted(() => ({
  refresh: vi.fn(),
  replace: vi.fn(),
  push: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => navigation,
}));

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
const history: AccountBalanceHistory = {
  account_id: bank.id,
  currency: "COP",
  opening_balance: "-25.56",
  balance: "74.44",
  date_from: null,
  date_to: null,
  by_period: [
    { period: "2026-11", balance: "-25.56" },
    { period: "2026-12", balance: "74.44" },
  ],
};

function renderManager({
  accounts = [cash, bank],
  historyData = history,
  historyError = null,
  selectedAccountId = bank.id,
}: {
  accounts?: Account[];
  historyData?: AccountBalanceHistory | null;
  historyError?: string | null;
  selectedAccountId?: string;
} = {}) {
  render(
    <AccountsManager
      accounts={accounts}
      history={historyData}
      historyError={historyError}
      selectedAccountId={selectedAccountId}
    />,
  );
}

describe("AccountsManager", () => {
  beforeEach(() => {
    navigation.refresh.mockReset();
    navigation.replace.mockReset();
    navigation.push.mockReset();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("shows an empty state with no accounts and hides the history selector", () => {
    renderManager({ accounts: [], historyData: null, selectedAccountId: "" });

    expect(screen.getByText("No accounts yet")).toBeInTheDocument();
    expect(
      screen.queryByLabelText("Balance history account"),
    ).not.toBeInTheDocument();
    expect(screen.getByLabelText("Account name")).toBeInTheDocument();
  });

  it("validates account names and opening balances locally", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    renderManager();
    fireEvent.change(screen.getByLabelText("Account name"), {
      target: { value: "   " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));

    expect(screen.getByText("Enter an account name.")).toBeInTheDocument();
    expect(screen.getByLabelText("Account name")).toHaveAttribute(
      "aria-invalid",
      "true",
    );

    fireEvent.change(screen.getByLabelText("Account name"), {
      target: { value: "a".repeat(101) },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));
    expect(screen.getByText("Use at most 100 characters.")).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Account name"), {
      target: { value: "Bank" },
    });
    for (const [value, message] of [
      ["1.234", "Use at most 2 decimal places."],
      ["12.5.6", "Use digits with up to 2 decimals, for example -25.56."],
      ["1000000000000.00", "Use digits with up to 2 decimals, for example -25.56."],
    ] as const) {
      fireEvent.change(screen.getByLabelText("Opening balance (optional)"), {
        target: { value },
      });
      fireEvent.click(screen.getByRole("button", { name: "Create account" }));
      expect(screen.getByText(message)).toBeInTheDocument();
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("creates an account with an optional exact opening balance", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(Response.json({ account: bank }, { status: 201 }));
    vi.stubGlobal("fetch", fetchMock);

    renderManager();
    fireEvent.change(screen.getByLabelText("Account name"), {
      target: { value: "  Bank  " },
    });
    fireEvent.change(screen.getByLabelText("Opening balance (optional)"), {
      target: { value: " -25.56 " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));

    await waitFor(() => {
      expect(navigation.refresh).toHaveBeenCalledOnce();
    });
    expect(fetchMock).toHaveBeenCalledWith("/api/accounts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Bank", opening_balance: "-25.56" }),
    });
    expect(typeof JSON.parse(fetchMock.mock.calls[0][1].body as string).opening_balance).toBe(
      "string",
    );
    expect(screen.getByLabelText("Account name")).toHaveValue("");
    expect(screen.getByLabelText("Opening balance (optional)")).toHaveValue("");
  });

  it("omits the opening balance when left blank", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(Response.json({ account: cash }, { status: 201 }));
    vi.stubGlobal("fetch", fetchMock);

    renderManager();
    fireEvent.change(screen.getByLabelText("Account name"), {
      target: { value: "Bank" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));

    await waitFor(() => {
      expect(navigation.refresh).toHaveBeenCalledOnce();
    });
    expect(fetchMock).toHaveBeenCalledWith("/api/accounts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Bank" }),
    });
  });

  it("shows the duplicate account 409 explicitly", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        Response.json({ error: "duplicate_account" }, { status: 409 }),
      ),
    );

    renderManager();
    fireEvent.change(screen.getByLabelText("Account name"), {
      target: { value: "Bank" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "An account with that name already exists.",
    );
    expect(navigation.refresh).not.toHaveBeenCalled();
  });

  it("edits the name and opening balance of an account", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(Response.json({ account: bank }));
    vi.stubGlobal("fetch", fetchMock);

    renderManager();
    fireEvent.click(screen.getByRole("button", { name: "Edit Bank" }));

    const nameField = screen.getByLabelText("New name for Bank");
    expect(nameField).toHaveFocus();
    fireEvent.change(nameField, { target: { value: "  Savings  " } });
    fireEvent.change(screen.getByLabelText("Opening balance for Bank"), {
      target: { value: " -30.00 " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => {
      expect(navigation.refresh).toHaveBeenCalledOnce();
    });
    expect(fetchMock).toHaveBeenCalledWith(`/api/accounts/${bank.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Savings", opening_balance: "-30.00" }),
    });
    expect(screen.queryByLabelText("New name for Bank")).not.toBeInTheDocument();
  });

  it("validates the edit form locally and supports cancel", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    renderManager();
    fireEvent.click(screen.getByRole("button", { name: "Edit Bank" }));
    fireEvent.change(screen.getByLabelText("New name for Bank"), {
      target: { value: " " },
    });
    fireEvent.change(screen.getByLabelText("Opening balance for Bank"), {
      target: { value: "" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(screen.getByText("Enter an account name.")).toBeInTheDocument();
    expect(screen.getByText("Enter an opening balance.")).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByLabelText("New name for Bank")).not.toBeInTheDocument();
  });

  it("shows duplicate 409 while renaming", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        Response.json({ error: "duplicate_account" }, { status: 409 }),
      ),
    );

    renderManager();
    fireEvent.click(screen.getByRole("button", { name: "Edit Bank" }));
    fireEvent.change(screen.getByLabelText("New name for Bank"), {
      target: { value: "Efectivo" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "An account with that name already exists.",
    );
  });

  it("reports edit validation and authorization errors", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        Response.json({ error: "invalid_account" }, { status: 422 }),
      ),
    );
    renderManager();
    fireEvent.click(screen.getByRole("button", { name: "Edit Bank" }));
    fireEvent.change(screen.getByLabelText("Opening balance for Bank"), {
      target: { value: "1.23" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Check the account name and opening balance.",
    );

    cleanup();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        Response.json({ error: "forbidden" }, { status: 403 }),
      ),
    );
    renderManager();
    fireEvent.click(screen.getByRole("button", { name: "Edit Bank" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "do not have permission",
    );
  });

  it("does not offer delete for the default account and explains why", () => {
    renderManager();

    expect(
      screen.queryByRole("button", { name: "Delete Efectivo" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByText("The default account cannot be deleted."),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Delete Bank" })).toBeInTheDocument();
  });

  it("requires confirmation before deleting and can be cancelled", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    renderManager();
    fireEvent.click(screen.getByRole("button", { name: "Delete Bank" }));

    expect(
      screen.getByText("Delete “Bank”? This cannot be undone."),
    ).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Keep account" }));
    expect(
      screen.queryByText("Delete “Bank”? This cannot be undone."),
    ).not.toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("deletes after confirmation and refreshes", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);

    renderManager();
    fireEvent.click(screen.getByRole("button", { name: "Delete Bank" }));
    fireEvent.click(screen.getByRole("button", { name: "Yes, delete" }));

    await waitFor(() => {
      expect(navigation.refresh).toHaveBeenCalledOnce();
    });
    expect(fetchMock).toHaveBeenCalledWith(`/api/accounts/${bank.id}`, {
      method: "DELETE",
    });
  });

  it("shows default-account and in-use 409 errors clearly without removing the row", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        Response.json({ error: "default_account" }, { status: 409 }),
      ),
    );
    renderManager();
    fireEvent.click(screen.getByRole("button", { name: "Delete Bank" }));
    fireEvent.click(screen.getByRole("button", { name: "Yes, delete" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The default account cannot be deleted.",
    );
    expect(navigation.refresh).not.toHaveBeenCalled();

    cleanup();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        Response.json({ error: "account_in_use" }, { status: 409 }),
      ),
    );
    renderManager();
    fireEvent.click(screen.getByRole("button", { name: "Delete Bank" }));
    fireEvent.click(screen.getByRole("button", { name: "Yes, delete" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "has movements and cannot be deleted",
    );
    expect(screen.getAllByText("Bank").length).toBeGreaterThan(0);
  });

  it("handles 401, 404 and network failures", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        Response.json({ error: "unauthorized" }, { status: 401 }),
      ),
    );
    renderManager();
    fireEvent.change(screen.getByLabelText("Account name"), {
      target: { value: "Bank" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));
    await waitFor(() => {
      expect(navigation.replace).toHaveBeenCalledWith("/api/session/expired");
    });

    cleanup();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        Response.json({ error: "not_found" }, { status: 404 }),
      ),
    );
    renderManager();
    fireEvent.click(screen.getByRole("button", { name: "Delete Bank" }));
    fireEvent.click(screen.getByRole("button", { name: "Yes, delete" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "That account no longer exists.",
    );

    cleanup();
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("down")));
    renderManager();
    fireEvent.change(screen.getByLabelText("Account name"), {
      target: { value: "Bank" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Could not reach the server",
    );
  });

  it("shows monthly history from the backend and switches accounts", () => {
    renderManager();

    expect(screen.getByText("November 2026")).toBeInTheDocument();
    expect(screen.getAllByText("−25,56 COP").length).toBeGreaterThan(0);
    expect(screen.getByText("December 2026")).toBeInTheDocument();
    expect(screen.getAllByText("74,44 COP").length).toBeGreaterThan(0);

    fireEvent.change(screen.getByLabelText("Balance history account"), {
      target: { value: cash.id },
    });
    expect(navigation.push).toHaveBeenCalledWith("/accounts?account=a1");
  });

  it("shows loading, empty and error states for the balance history", () => {
    renderManager({ historyData: null });
    expect(screen.getByRole("status")).toHaveTextContent(
      "Loading balance history…",
    );
    cleanup();

    renderManager({
      historyData: { ...history, by_period: [] },
    });
    expect(screen.getByText("No balance history yet")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    cleanup();

    renderManager({
      historyData: null,
      historyError: "Could not load the balance history. Try again later.",
    });
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Could not load the balance history",
    );
    expect(screen.queryByText("No balance history yet")).not.toBeInTheDocument();
  });
});

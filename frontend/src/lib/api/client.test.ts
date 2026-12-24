import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import * as client from "./client";
import {
  ApiError,
  createAccount,
  createBudget,
  createCategory,
  createMovement,
  createRecurringMovement,
  deactivateRecurringMovement,
  deleteAccount,
  deleteBudget,
  deleteCategory,
  deleteMovement,
  generateRecurringMovements,
  getDueRecurringMovements,
  getAccountBalanceHistory,
  getCurrentUser,
  getMovementSummary,
  listAccounts,
  listBudgets,
  listMovements,
  listRecurringMovements,
  login,
  sendAssistantMessage,
  updateAccount,
  updateBudget,
  updateCategory,
  updateMovement,
  updateRecurringMovement,
} from "./client";

const profile = {
  id: "11111111-1111-1111-1111-111111111111",
  email: "user@example.com",
  full_name: "Test User",
  role: "user",
  active: true,
};

describe("API client", () => {
  beforeEach(() => {
    process.env.API_BASE_URL = "http://api.test";
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("gives only the assistant chat 130 s; every other call keeps 10 s", async () => {
    const timeout = vi.spyOn(AbortSignal, "timeout");
    const fetchMock = vi
      .fn()
      .mockImplementation(() => Promise.resolve(Response.json({ body: null })));
    vi.stubGlobal("fetch", fetchMock);

    const others = Object.entries(client).filter(
      ([name]) => name !== "ApiError" && name !== "sendAssistantMessage",
    );
    expect(others.length).toBeGreaterThan(20);
    for (const [name, call] of others) {
      timeout.mockClear();
      await (call as (...args: unknown[]) => Promise<unknown>)("token", "id", {});
      expect(timeout.mock.calls, name).toEqual([[10_000]]);
    }

    timeout.mockClear();
    await sendAssistantMessage("token", [{ role: "user", content: "Hola" }]);
    expect(timeout.mock.calls).toEqual([[130_000]]);
    const [url, init] = fetchMock.mock.lastCall as [string, RequestInit];
    expect(url).toBe("http://api.test/assistant/chat");
    expect(init.method).toBe("POST");
    expect(init.body).toBe(
      JSON.stringify({ messages: [{ role: "user", content: "Hola" }] }),
    );
  });

  it("sends the bearer token and returns the profile body", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      Response.json({ status: 200, body: profile }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(getCurrentUser("token-123")).resolves.toEqual(profile);

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("http://api.test/users/me");
    expect((init.headers as Record<string, string>).Authorization).toBe(
      "Bearer token-123",
    );
  });

  it("maps 401 and 403 to different typed errors", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(null, { status: 401 })),
    );
    await expect(login("a@b.co", "pw")).rejects.toMatchObject({
      name: "ApiError",
      kind: "unauthorized",
      status: 401,
    });

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(null, { status: 403 })),
    );
    await expect(login("a@b.co", "pw")).rejects.toMatchObject({
      kind: "forbidden",
      status: 403,
    });
  });

  it("maps timeouts and network failures clearly", async () => {
    const timeout = new Error("timed out");
    timeout.name = "TimeoutError";
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(timeout));
    await expect(getCurrentUser("token")).rejects.toMatchObject({
      kind: "timeout",
      status: null,
    });

    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("down")));
    await expect(getCurrentUser("token")).rejects.toMatchObject({
      kind: "network",
    });
  });

  it("marks non-auth failures as generic HTTP errors", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(null, { status: 500 })),
    );
    const error = await getCurrentUser("token").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ kind: "http", status: 500 });
  });

  it("calls category routes with the documented methods and paths", async () => {
    const fetchMock = vi.fn().mockImplementation(() =>
      Promise.resolve(
        Response.json({ status: 201, body: { id: "c1", name: "Food" } }),
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    await createCategory("token", "Food");
    await updateCategory("token", "c1", "Groceries");
    await deleteCategory("token", "c1");

    const calls = fetchMock.mock.calls as Array<[string, RequestInit]>;
    expect(calls[0][0]).toBe("http://api.test/categories/");
    expect(calls[0][1].method).toBe("POST");
    expect(calls[1][0]).toBe("http://api.test/categories/c1");
    expect(calls[1][1].method).toBe("PATCH");
    expect(calls[1][1].body).toBe(JSON.stringify({ name: "Groceries" }));
    expect(calls[2][0]).toBe("http://api.test/categories/c1");
    expect(calls[2][1].method).toBe("DELETE");
    for (const [, init] of calls) {
      expect((init.headers as Record<string, string>).Authorization).toBe(
        "Bearer token",
      );
    }
  });

  it("calls account routes with exact balances, updates, deletes and history", async () => {
    const account = {
      id: "a1",
      name: "Bank",
      is_default: false,
      opening_balance: "100.00",
      balance: "87.50",
    };
    const history = {
      account_id: "a1",
      currency: "COP",
      opening_balance: "100.00",
      balance: "87.50",
      date_from: "2026-12-01",
      date_to: "2026-12-31",
      by_period: [{ period: "2026-12", balance: "87.50" }],
    };
    const fetchMock = vi.fn().mockImplementation((url: string, init: RequestInit) =>
      Promise.resolve(
        Response.json({
          status: 200,
          body: url.includes("balance-history")
            ? history
            : init.method === "GET"
              ? [account]
              : account,
        }),
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(listAccounts("token")).resolves.toEqual([account]);
    await createAccount("token", "Bank");
    await createAccount("token", "Bank", "-25.56");
    await updateAccount("token", "a1", {
      name: "Savings",
      opening_balance: "-25.56",
    });
    await deleteAccount("token", "a1");
    await expect(
      getAccountBalanceHistory("token", "a1", "2026-12-01", "2026-12-31"),
    ).resolves.toEqual(history);
    await getAccountBalanceHistory("token", "a1");

    const calls = fetchMock.mock.calls as Array<[string, RequestInit]>;
    expect(calls[0][0]).toBe("http://api.test/accounts/");
    expect(calls[0][1].method).toBe("GET");
    expect(calls[1][0]).toBe("http://api.test/accounts/");
    expect(calls[1][1].method).toBe("POST");
    expect(calls[1][1].body).toBe(JSON.stringify({ name: "Bank" }));
    expect(calls[2][1].body).toBe(
      JSON.stringify({ name: "Bank", opening_balance: "-25.56" }),
    );
    expect(calls[3][0]).toBe("http://api.test/accounts/a1");
    expect(calls[3][1].method).toBe("PATCH");
    expect(calls[3][1].body).toBe(
      JSON.stringify({ name: "Savings", opening_balance: "-25.56" }),
    );
    expect(calls[4][0]).toBe("http://api.test/accounts/a1");
    expect(calls[4][1].method).toBe("DELETE");
    expect(calls[5][0]).toBe(
      "http://api.test/accounts/a1/balance-history?date_from=2026-12-01&date_to=2026-12-31",
    );
    expect(calls[5][1].method).toBe("GET");
    expect(calls[6][0]).toBe("http://api.test/accounts/a1/balance-history");
    for (const [, init] of calls) {
      expect((init.headers as Record<string, string>).Authorization).toBe(
        "Bearer token",
      );
    }
  });

  it("preserves a backend error detail on generic HTTP failures", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        Response.json(
          {
            status: 409,
            body: { message: "Default account cannot be deleted" },
          },
          { status: 409 },
        ),
      ),
    );

    await expect(deleteAccount("token", "a1")).rejects.toMatchObject({
      kind: "http",
      status: 409,
      detail: "Default account cannot be deleted",
    });
  });

  it("calls movement routes with exact decimal strings and transfers", async () => {
    const movement = {
      id: "m1",
      type: "income",
      category_id: "11111111-1111-1111-1111-111111111111",
      account_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      transfer_account_id: null,
      description: null,
      amount: "12.50",
      currency: "COP",
      occurred_at: "2026-12-14",
      created_at: "2026-12-14T10:00:00Z",
    };
    const summary = {
      currency: "COP",
      date_from: "2026-12-01",
      date_to: "2026-12-31",
      total_income: "0.00",
      total_expense: "0.00",
      balance: "0.00",
      by_category: [],
      by_period: [],
    };
    const fetchMock = vi.fn().mockImplementation((url: string) =>
      Promise.resolve(
        Response.json({
          status: 200,
          body: url.includes("/summary") ? summary : movement,
        }),
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const input = {
      type: "income" as const,
      category_id: "11111111-1111-1111-1111-111111111111",
      account_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      transfer_account_id: null,
      amount: "12.50",
      occurred_at: "2026-12-14",
      description: null,
    };
    const transfer = {
      type: "transfer" as const,
      category_id: null,
      account_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      transfer_account_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      amount: "25.00",
      occurred_at: "2026-12-14",
      description: "ATM",
    };
    await listMovements("token");
    await createMovement("token", input);
    await updateMovement("token", "m1", input);
    await deleteMovement("token", "m1");
    await createMovement("token", transfer);
    await updateMovement("token", "m1", transfer);
    const incomeBody = {
      type: input.type,
      category_id: input.category_id,
      account_id: input.account_id,
      amount: input.amount,
      occurred_at: input.occurred_at,
      description: input.description,
    };
    await updateMovement("token", "m1", input);
    await getMovementSummary("token", "2026-12-01", "2026-12-31");

    const calls = fetchMock.mock.calls as Array<[string, RequestInit]>;
    expect(calls[0][0]).toBe("http://api.test/movements/");
    expect(calls[0][1].method).toBe("GET");
    expect(calls[1][0]).toBe("http://api.test/movements/");
    expect(calls[1][1].method).toBe("POST");
    expect(calls[1][1].body).toBe(JSON.stringify(input));
    expect(JSON.parse(calls[1][1].body as string).amount).toBe("12.50");
    expect(calls[2][0]).toBe("http://api.test/movements/m1");
    expect(calls[2][1].method).toBe("PATCH");
    expect(calls[3][0]).toBe("http://api.test/movements/m1");
    expect(calls[3][1].method).toBe("DELETE");
    expect(calls[4][0]).toBe("http://api.test/movements/");
    expect(calls[4][1].body).toBe(JSON.stringify(transfer));
    expect(calls[5][0]).toBe("http://api.test/movements/m1");
    expect(calls[5][1].body).toBe(
      JSON.stringify({
        type: transfer.type,
        account_id: transfer.account_id,
        transfer_account_id: transfer.transfer_account_id,
        amount: transfer.amount,
        occurred_at: transfer.occurred_at,
        description: transfer.description,
      }),
    );
    expect(JSON.parse(calls[5][1].body as string)).not.toHaveProperty(
      "category_id",
    );
    expect(calls[6][1].body).toBe(JSON.stringify(incomeBody));
    expect(JSON.parse(calls[6][1].body as string)).not.toHaveProperty(
      "transfer_account_id",
    );
    expect(calls[7][0]).toBe(
      "http://api.test/movements/summary?date_from=2026-12-01&date_to=2026-12-31",
    );
    for (const [, init] of calls) {
      expect((init.headers as Record<string, string>).Authorization).toBe(
        "Bearer token",
      );
    }
  });

  it("reads the due recurring count without generating", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(Response.json({ status: 200, body: { due_count: 3 } }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(getDueRecurringMovements("token")).resolves.toEqual({
      due_count: 3,
    });
    expect(fetchMock.mock.calls[0][0]).toBe(
      "http://api.test/recurring-movements/due",
    );
    expect(fetchMock.mock.calls[0][1].method).toBe("GET");
  });

  it("calls budget and recurring routes with exact strings and idempotent generation", async () => {
    const CATEGORY_ID = "11111111-1111-1111-1111-111111111111";
    const ACCOUNT_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const budget = {
      id: "b1",
      category_id: CATEGORY_ID,
      period: "2026-12",
      amount: "100.00",
      spent: "25.50",
      remaining: "74.50",
      currency: "COP",
    };
    const template = {
      id: "r1",
      type: "expense" as const,
      category_id: CATEGORY_ID,
      account_id: ACCOUNT_ID,
      amount: "50.00",
      description: "Rent",
      start_date: "2026-12-31",
      end_date: null,
    };
    const generation = { generated_count: 1, movements: [] };
    const fetchMock = vi
      .fn()
      .mockImplementation((url: string, init: RequestInit) => {
        const method = init.method ?? "GET";
        if (url.includes("/budgets")) {
          if (method === "GET") {
            return Promise.resolve(Response.json({ status: 200, body: [budget] }));
          }
          if (method === "DELETE") {
            return Promise.resolve(
              Response.json({ status: 200, body: { message: "Budget deleted" } }),
            );
          }
          return Promise.resolve(
            Response.json({ status: method === "POST" ? 201 : 200, body: budget }),
          );
        }
        if (url.endsWith("/generate")) {
          return Promise.resolve(
            Response.json({ status: 200, body: generation }),
          );
        }
        if (method === "GET") {
          return Promise.resolve(
            Response.json({ status: 200, body: [template] }),
          );
        }
        if (method === "DELETE") {
          return Promise.resolve(
            Response.json({
              status: 200,
              body: { message: "Recurring movement deactivated" },
            }),
          );
        }
        return Promise.resolve(
          Response.json({
            status: method === "POST" ? 201 : 200,
            body: template,
          }),
        );
      });
    vi.stubGlobal("fetch", fetchMock);

    await expect(listBudgets("token", "2026-12")).resolves.toEqual([budget]);
    await createBudget("token", {
      category_id: CATEGORY_ID,
      period: "2026-12",
      amount: "100.00",
    });
    await updateBudget("token", "b1", { amount: "120.00" });
    await deleteBudget("token", "b1");
    await expect(listRecurringMovements("token")).resolves.toEqual([template]);
    await createRecurringMovement("token", {
      type: "expense",
      category_id: CATEGORY_ID,
      account_id: ACCOUNT_ID,
      amount: "50.00",
      description: "Rent",
      start_date: "2026-12-31",
      end_date: null,
    });
    await updateRecurringMovement("token", "r1", {
      amount: "55.00",
      description: null,
      end_date: null,
    });
    await deactivateRecurringMovement("token", "r1");
    await expect(generateRecurringMovements("token")).resolves.toEqual(generation);

    const calls = fetchMock.mock.calls as Array<[string, RequestInit]>;
    expect(calls[0][0]).toBe("http://api.test/budgets/?period=2026-12");
    expect(calls[0][1].method).toBe("GET");
    expect(calls[1][0]).toBe("http://api.test/budgets/");
    expect(calls[1][1].method).toBe("POST");
    expect(calls[1][1].body).toBe(
      JSON.stringify({
        category_id: CATEGORY_ID,
        period: "2026-12",
        amount: "100.00",
      }),
    );
    expect(typeof JSON.parse(calls[1][1].body as string).amount).toBe("string");
    expect(calls[2][0]).toBe("http://api.test/budgets/b1");
    expect(calls[2][1].method).toBe("PATCH");
    expect(calls[2][1].body).toBe(JSON.stringify({ amount: "120.00" }));
    expect(calls[3][0]).toBe("http://api.test/budgets/b1");
    expect(calls[3][1].method).toBe("DELETE");
    expect(calls[4][0]).toBe("http://api.test/recurring-movements/");
    expect(calls[4][1].method).toBe("GET");
    expect(calls[5][0]).toBe("http://api.test/recurring-movements/");
    expect(calls[5][1].method).toBe("POST");
    expect(calls[5][1].body).toBe(
      JSON.stringify({
        type: "expense",
        category_id: CATEGORY_ID,
        account_id: ACCOUNT_ID,
        amount: "50.00",
        description: "Rent",
        start_date: "2026-12-31",
        end_date: null,
      }),
    );
    expect(calls[6][0]).toBe("http://api.test/recurring-movements/r1");
    expect(calls[6][1].method).toBe("PATCH");
    expect(calls[6][1].body).toBe(
      JSON.stringify({ amount: "55.00", description: null, end_date: null }),
    );
    expect(calls[7][0]).toBe("http://api.test/recurring-movements/r1");
    expect(calls[7][1].method).toBe("DELETE");
    expect(calls[8][0]).toBe("http://api.test/recurring-movements/generate");
    expect(calls[8][1].method).toBe("POST");
    expect(calls[8][1].body).toBeUndefined();
    for (const [, init] of calls) {
      expect((init.headers as Record<string, string>).Authorization).toBe(
        "Bearer token",
      );
    }
  });
});

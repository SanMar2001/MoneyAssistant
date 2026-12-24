import "server-only";

import type {
  ApiResponse,
  Account,
  AccountBalanceHistory,
  AssistantChatResponse,
  AssistantMessage,
  Budget,
  BudgetInput,
  BudgetUpdateInput,
  Category,
  LoginResponse,
  Movement,
  MovementInput,
  MovementSummary,
  RecurringDue,
  RecurringGenerationResult,
  RecurringMovement,
  RecurringMovementInput,
  RecurringMovementUpdateInput,
  UserProfile,
} from "./types";

const REQUEST_TIMEOUT_MS = 10_000;
// Above the backend's total turn limit (AI_TURN_TIMEOUT_SECONDS, at most 120 s),
// so the backend answers first.
const ASSISTANT_CHAT_TIMEOUT_MS = 130_000;

export type ApiErrorKind =
  | "unauthorized"
  | "forbidden"
  | "network"
  | "timeout"
  | "http";

export class ApiError extends Error {
  readonly kind: ApiErrorKind;
  readonly status: number | null;
  readonly detail: string | null;

  constructor(
    kind: ApiErrorKind,
    status: number | null,
    message: string,
    detail: string | null = null,
  ) {
    super(message);
    this.name = "ApiError";
    this.kind = kind;
    this.status = status;
    this.detail = detail;
  }
}

async function errorDetail(response: Response): Promise<string | null> {
  try {
    const payload = (await response.json()) as {
      detail?: unknown;
      body?: { message?: unknown };
    };
    if (typeof payload?.body?.message === "string") {
      return payload.body.message;
    }
    if (typeof payload?.detail === "string") {
      return payload.detail;
    }
  } catch {
    // Non-JSON error bodies keep a null detail.
  }
  return null;
}

function apiBaseUrl(): string {
  const value = process.env.API_BASE_URL;
  if (!value) {
    throw new ApiError("http", null, "API_BASE_URL is not configured");
  }
  return value.replace(/\/+$/, "");
}

interface RequestOptions {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  body?: unknown;
  token?: string;
  timeoutMs?: number;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }

  let response: Response;
  try {
    response = await fetch(`${apiBaseUrl()}${path}`, {
      method: options.method ?? "GET",
      headers,
      body:
        options.body === undefined ? undefined : JSON.stringify(options.body),
      cache: "no-store",
      signal: AbortSignal.timeout(options.timeoutMs ?? REQUEST_TIMEOUT_MS),
    });
  } catch (error) {
    if (error instanceof Error && error.name === "TimeoutError") {
      throw new ApiError("timeout", null, "The API request timed out");
    }
    throw new ApiError("network", null, "Could not reach the API");
  }

  if (response.status === 401) {
    throw new ApiError("unauthorized", 401, "Unauthorized");
  }
  if (response.status === 403) {
    throw new ApiError("forbidden", 403, "Forbidden");
  }
  if (!response.ok) {
    throw new ApiError(
      "http",
      response.status,
      `API request failed with status ${response.status}`,
      await errorDetail(response),
    );
  }

  return (await response.json()) as T;
}

export async function login(
  email: string,
  password: string,
): Promise<LoginResponse> {
  return request<LoginResponse>("/auth/login", {
    method: "POST",
    body: { email, password },
  });
}

// Returns the token that replaces the caller's; every earlier one stops working.
export async function changePassword(
  token: string,
  currentPassword: string,
  newPassword: string,
): Promise<LoginResponse> {
  return request<LoginResponse>("/users/me/password", {
    method: "POST",
    body: { current_password: currentPassword, new_password: newPassword },
    token,
  });
}

export async function getCurrentUser(token: string): Promise<UserProfile> {
  const response = await request<ApiResponse<UserProfile>>("/users/me", {
    token,
  });
  return response.body;
}

export async function listCategories(token: string): Promise<Category[]> {
  const response = await request<ApiResponse<Category[]>>("/categories/", {
    token,
  });
  return response.body;
}

export async function listAccounts(token: string): Promise<Account[]> {
  const response = await request<ApiResponse<Account[]>>("/accounts/", { token });
  return response.body;
}

export async function createAccount(
  token: string,
  name: string,
  openingBalance?: string,
): Promise<Account> {
  const body: { name: string; opening_balance?: string } = { name };
  if (openingBalance !== undefined) {
    body.opening_balance = openingBalance;
  }
  const response = await request<ApiResponse<Account>>("/accounts/", {
    method: "POST",
    body,
    token,
  });
  return response.body;
}

export interface AccountUpdateInput {
  name?: string;
  opening_balance?: string;
}

export async function updateAccount(
  token: string,
  id: string,
  input: AccountUpdateInput,
): Promise<Account> {
  const response = await request<ApiResponse<Account>>(
    `/accounts/${encodeURIComponent(id)}`,
    { method: "PATCH", body: input, token },
  );
  return response.body;
}

export async function deleteAccount(token: string, id: string): Promise<void> {
  await request<ApiResponse<{ message: string }>>(
    `/accounts/${encodeURIComponent(id)}`,
    { method: "DELETE", token },
  );
}

export async function getAccountBalanceHistory(
  token: string,
  id: string,
  dateFrom?: string,
  dateTo?: string,
): Promise<AccountBalanceHistory> {
  const query = new URLSearchParams();
  if (dateFrom) {
    query.set("date_from", dateFrom);
  }
  if (dateTo) {
    query.set("date_to", dateTo);
  }
  const suffix = query.toString() ? `?${query.toString()}` : "";
  const response = await request<ApiResponse<AccountBalanceHistory>>(
    `/accounts/${encodeURIComponent(id)}/balance-history${suffix}`,
    { token },
  );
  return response.body;
}

export async function createCategory(
  token: string,
  name: string,
): Promise<Category> {
  const response = await request<ApiResponse<Category>>("/categories/", {
    method: "POST",
    body: { name },
    token,
  });
  return response.body;
}

export async function updateCategory(
  token: string,
  id: string,
  name: string,
): Promise<Category> {
  const response = await request<ApiResponse<Category>>(
    `/categories/${encodeURIComponent(id)}`,
    { method: "PATCH", body: { name }, token },
  );
  return response.body;
}

export async function deleteCategory(
  token: string,
  id: string,
): Promise<void> {
  await request<ApiResponse<{ message: string }>>(
    `/categories/${encodeURIComponent(id)}`,
    { method: "DELETE", token },
  );
}

// Query parameters of GET /movements/; empty values are left out.
export async function listMovements(
  token: string,
  filters: Record<string, string> = {},
): Promise<Movement[]> {
  const query = new URLSearchParams(
    Object.entries(filters).filter(([, value]) => value),
  ).toString();
  const response = await request<ApiResponse<Movement[]>>(
    query ? `/movements/?${query}` : "/movements/",
    { token },
  );
  return response.body;
}

export async function getMovementSummary(
  token: string,
  dateFrom: string,
  dateTo: string,
): Promise<MovementSummary> {
  const query = new URLSearchParams({ date_from: dateFrom, date_to: dateTo });
  const response = await request<ApiResponse<MovementSummary>>(
    `/movements/summary?${query.toString()}`,
    { token },
  );
  return response.body;
}

export async function createMovement(
  token: string,
  input: MovementInput,
): Promise<Movement> {
  const response = await request<ApiResponse<Movement>>("/movements/", {
    method: "POST",
    body: input,
    token,
  });
  return response.body;
}

export async function updateMovement(
  token: string,
  id: string,
  input: MovementInput,
): Promise<Movement> {
  // The update schema rejects explicit nulls, so omit the field that does not
  // apply to the movement type.
  const body =
    input.type === "transfer"
      ? {
          type: input.type,
          account_id: input.account_id,
          transfer_account_id: input.transfer_account_id,
          amount: input.amount,
          occurred_at: input.occurred_at,
          description: input.description,
        }
      : {
          type: input.type,
          category_id: input.category_id,
          account_id: input.account_id,
          amount: input.amount,
          occurred_at: input.occurred_at,
          description: input.description,
        };
  const response = await request<ApiResponse<Movement>>(
    `/movements/${encodeURIComponent(id)}`,
    { method: "PATCH", body, token },
  );
  return response.body;
}

// The backend answers DELETE with 200 and a body; the caller ignores it.
export async function deleteMovement(
  token: string,
  id: string,
): Promise<void> {
  await request<ApiResponse<{ message: string }>>(
    `/movements/${encodeURIComponent(id)}`,
    { method: "DELETE", token },
  );
}

export async function listBudgets(
  token: string,
  period: string,
): Promise<Budget[]> {
  const query = new URLSearchParams({ period });
  const response = await request<ApiResponse<Budget[]>>(
    `/budgets/?${query.toString()}`,
    { token },
  );
  return response.body;
}

export async function createBudget(
  token: string,
  input: BudgetInput,
): Promise<Budget> {
  const response = await request<ApiResponse<Budget>>("/budgets/", {
    method: "POST",
    body: input,
    token,
  });
  return response.body;
}

export async function updateBudget(
  token: string,
  id: string,
  input: BudgetUpdateInput,
): Promise<Budget> {
  const response = await request<ApiResponse<Budget>>(
    `/budgets/${encodeURIComponent(id)}`,
    { method: "PATCH", body: input, token },
  );
  return response.body;
}

export async function deleteBudget(token: string, id: string): Promise<void> {
  await request<ApiResponse<{ message: string }>>(
    `/budgets/${encodeURIComponent(id)}`,
    { method: "DELETE", token },
  );
}

export async function listRecurringMovements(
  token: string,
): Promise<RecurringMovement[]> {
  const response = await request<ApiResponse<RecurringMovement[]>>(
    "/recurring-movements/",
    { token },
  );
  return response.body;
}

export async function createRecurringMovement(
  token: string,
  input: RecurringMovementInput,
): Promise<RecurringMovement> {
  const response = await request<ApiResponse<RecurringMovement>>(
    "/recurring-movements/",
    { method: "POST", body: input, token },
  );
  return response.body;
}

export async function updateRecurringMovement(
  token: string,
  id: string,
  input: RecurringMovementUpdateInput,
): Promise<RecurringMovement> {
  const response = await request<ApiResponse<RecurringMovement>>(
    `/recurring-movements/${encodeURIComponent(id)}`,
    { method: "PATCH", body: input, token },
  );
  return response.body;
}

export async function deactivateRecurringMovement(
  token: string,
  id: string,
): Promise<void> {
  await request<ApiResponse<{ message: string }>>(
    `/recurring-movements/${encodeURIComponent(id)}`,
    { method: "DELETE", token },
  );
}

// Read-only: how many movements generateRecurringMovements would create now.
export async function getDueRecurringMovements(
  token: string,
): Promise<RecurringDue> {
  const response = await request<ApiResponse<RecurringDue>>(
    "/recurring-movements/due",
    { token },
  );
  return response.body;
}

export async function generateRecurringMovements(
  token: string,
): Promise<RecurringGenerationResult> {
  const response = await request<ApiResponse<RecurringGenerationResult>>(
    "/recurring-movements/generate",
    { method: "POST", token },
  );
  return response.body;
}

export async function sendAssistantMessage(
  token: string,
  messages: AssistantMessage[],
): Promise<AssistantChatResponse> {
  const response = await request<ApiResponse<AssistantChatResponse>>(
    "/assistant/chat",
    {
      method: "POST",
      body: { messages },
      token,
      timeoutMs: ASSISTANT_CHAT_TIMEOUT_MS,
    },
  );
  return response.body;
}

// The caller only needs to know it was recorded.
export async function confirmAssistantAction(
  token: string,
  id: string,
): Promise<void> {
  await request<ApiResponse<unknown>>(
    `/assistant/actions/${encodeURIComponent(id)}/confirm`,
    { method: "POST", token },
  );
}

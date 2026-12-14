import "server-only";

import type {
  ApiResponse,
  Account,
  Category,
  LoginResponse,
  Movement,
  MovementInput,
  MovementSummary,
  UserProfile,
} from "./types";

const REQUEST_TIMEOUT_MS = 10_000;

export type ApiErrorKind =
  | "unauthorized"
  | "forbidden"
  | "network"
  | "timeout"
  | "http";

export class ApiError extends Error {
  readonly kind: ApiErrorKind;
  readonly status: number | null;

  constructor(kind: ApiErrorKind, status: number | null, message: string) {
    super(message);
    this.name = "ApiError";
    this.kind = kind;
    this.status = status;
  }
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
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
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

export async function createAccount(token: string, name: string): Promise<Account> {
  const response = await request<ApiResponse<Account>>("/accounts/", {
    method: "POST", body: { name }, token,
  });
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

export async function listMovements(token: string): Promise<Movement[]> {
  const response = await request<ApiResponse<Movement[]>>("/movements/", {
    token,
  });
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
  const response = await request<ApiResponse<Movement>>(
    `/movements/${encodeURIComponent(id)}`,
    { method: "PATCH", body: input, token },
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

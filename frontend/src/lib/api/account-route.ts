import { ApiError } from "./client";

export const MAX_ACCOUNT_NAME_LENGTH = 100;
export const DEFAULT_ACCOUNT_DELETE_MESSAGE = "Default account cannot be deleted";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Stricter than the backend: exact decimal string, at most 2 decimals, bounded
// to NUMERIC(14,2) by the integer digits.
const OPENING_BALANCE = /^-?\d{1,12}(\.\d{1,2})?$/;

export function parseAccountName(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > MAX_ACCOUNT_NAME_LENGTH) {
    return null;
  }
  return trimmed;
}

export function parseOpeningBalance(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  return OPENING_BALANCE.test(trimmed) ? trimmed : null;
}

export interface AccountCreateInput {
  name: string;
  opening_balance?: string;
}

export function parseAccountCreate(value: unknown): AccountCreateInput | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }
  const record = value as Record<string, unknown>;
  const name = parseAccountName(record.name);
  if (!name) {
    return null;
  }
  const input: AccountCreateInput = { name };
  if ("opening_balance" in record && record.opening_balance !== undefined) {
    const openingBalance = parseOpeningBalance(record.opening_balance);
    if (openingBalance === null) {
      return null;
    }
    input.opening_balance = openingBalance;
  }
  return input;
}

export interface AccountUpdateInput {
  name?: string;
  opening_balance?: string;
}

export function parseAccountUpdate(value: unknown): AccountUpdateInput | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }
  const record = value as Record<string, unknown>;
  const input: AccountUpdateInput = {};
  if ("name" in record) {
    const name = parseAccountName(record.name);
    if (!name) {
      return null;
    }
    input.name = name;
  }
  if ("opening_balance" in record) {
    const openingBalance = parseOpeningBalance(record.opening_balance);
    if (openingBalance === null) {
      return null;
    }
    input.opening_balance = openingBalance;
  }
  if (input.name === undefined && input.opening_balance === undefined) {
    return null;
  }
  return input;
}

// IDs come from the backend; a malformed path segment is treated as missing.
export function isAccountId(value: string): boolean {
  return UUID.test(value);
}

export function accountErrorResponse(
  error: unknown,
  conflict: "duplicate_account" | "delete",
): Response {
  if (error instanceof ApiError) {
    if (error.kind === "unauthorized") {
      return Response.json({ error: "unauthorized" }, { status: 401 });
    }
    if (error.kind === "forbidden") {
      return Response.json({ error: "forbidden" }, { status: 403 });
    }
    if (error.kind === "timeout") {
      return Response.json({ error: "upstream_timeout" }, { status: 504 });
    }
    if (error.kind === "network") {
      return Response.json({ error: "upstream_unavailable" }, { status: 502 });
    }
    if (error.status === 404) {
      return Response.json({ error: "not_found" }, { status: 404 });
    }
    if (error.status === 409) {
      if (conflict === "duplicate_account") {
        return Response.json({ error: "duplicate_account" }, { status: 409 });
      }
      if (error.detail === DEFAULT_ACCOUNT_DELETE_MESSAGE) {
        return Response.json({ error: "default_account" }, { status: 409 });
      }
      return Response.json({ error: "account_in_use" }, { status: 409 });
    }
    if (error.status === 422) {
      return Response.json({ error: "invalid_account" }, { status: 422 });
    }
  }
  return Response.json({ error: "account_request_failed" }, { status: 502 });
}

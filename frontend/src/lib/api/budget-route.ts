import { ApiError } from "./client";
import type { BudgetInput, BudgetUpdateInput } from "./types";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PERIOD = /^\d{4}-(0[1-9]|1[0-2])$/;
// Stricter than the backend: positive digits with at most 2 decimals.
const AMOUNT = /^\d{1,12}(\.\d{1,2})?$/;
const ZERO = /^0+(\.0{1,2})?$/;

function parseCategoryId(value: unknown): string | null {
  return typeof value === "string" && UUID.test(value) ? value : null;
}

function parsePeriod(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  if (!PERIOD.test(trimmed) || trimmed.startsWith("0000")) {
    return null;
  }
  return trimmed;
}

function parseAmount(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  if (!AMOUNT.test(trimmed) || ZERO.test(trimmed)) {
    return null;
  }
  return trimmed;
}

export function parseBudgetCreate(value: unknown): BudgetInput | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }
  const record = value as Record<string, unknown>;
  const categoryId = parseCategoryId(record.category_id);
  const period = parsePeriod(record.period);
  const amount = parseAmount(record.amount);
  if (!categoryId || !period || !amount) {
    return null;
  }
  return { category_id: categoryId, period, amount };
}

export function parseBudgetUpdate(value: unknown): BudgetUpdateInput | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }
  const record = value as Record<string, unknown>;
  const input: BudgetUpdateInput = {};
  if ("category_id" in record) {
    const categoryId = parseCategoryId(record.category_id);
    if (!categoryId) {
      return null;
    }
    input.category_id = categoryId;
  }
  if ("period" in record) {
    const period = parsePeriod(record.period);
    if (!period) {
      return null;
    }
    input.period = period;
  }
  if ("amount" in record) {
    const amount = parseAmount(record.amount);
    if (!amount) {
      return null;
    }
    input.amount = amount;
  }
  if (Object.keys(input).length === 0) {
    return null;
  }
  return input;
}

// IDs come from the backend; a malformed path segment is treated as missing.
export function isBudgetId(value: string): boolean {
  return UUID.test(value);
}

export function budgetErrorResponse(error: unknown): Response {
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
      return Response.json({ error: "duplicate_budget" }, { status: 409 });
    }
    if (error.status === 422) {
      return Response.json({ error: "invalid_budget" }, { status: 422 });
    }
  }
  return Response.json({ error: "budget_request_failed" }, { status: 502 });
}

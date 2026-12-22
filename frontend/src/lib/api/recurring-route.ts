import { ApiError } from "./client";
import { MAX_DESCRIPTION_LENGTH } from "./movement-route";
import type {
  RecurringMovementInput,
  RecurringMovementUpdateInput,
} from "./types";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
// Stricter than the backend: positive digits with at most 2 decimals.
const AMOUNT = /^\d{1,12}(\.\d{1,2})?$/;
const ZERO = /^0+(\.0{1,2})?$/;

const CREATE_KEYS = new Set([
  "type",
  "category_id",
  "account_id",
  "amount",
  "description",
  "start_date",
  "end_date",
]);
const UPDATE_KEYS = new Set([
  "category_id",
  "account_id",
  "amount",
  "description",
  "end_date",
]);

type Parsed<T> = { ok: true; value: T } | { ok: false };

function parseUuid(value: unknown): string | null {
  return typeof value === "string" && UUID.test(value) ? value : null;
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

function parseDate(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  return DATE.test(trimmed) ? trimmed : null;
}

function parseDescription(value: unknown): Parsed<string | null> {
  if (value === null) {
    return { ok: true, value: null };
  }
  if (typeof value !== "string") {
    return { ok: false };
  }
  const trimmed = value.trim();
  if (trimmed.length > MAX_DESCRIPTION_LENGTH) {
    return { ok: false };
  }
  return { ok: true, value: trimmed || null };
}

function parseNullableDate(value: unknown): Parsed<string | null> {
  if (value === null) {
    return { ok: true, value: null };
  }
  const date = parseDate(value);
  return date ? { ok: true, value: date } : { ok: false };
}

function hasUnknownKeys(record: Record<string, unknown>, allowed: Set<string>) {
  return Object.keys(record).some((key) => !allowed.has(key));
}

// Mirrors RecurringMovementCreate (extra fields are forbidden by the backend).
export function parseRecurringMovementCreate(
  value: unknown,
): RecurringMovementInput | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }
  const record = value as Record<string, unknown>;
  if (hasUnknownKeys(record, CREATE_KEYS)) {
    return null;
  }
  const { type } = record;
  if (type !== "income" && type !== "expense") {
    return null;
  }
  const categoryId = parseUuid(record.category_id);
  const accountId = parseUuid(record.account_id);
  const amount = parseAmount(record.amount);
  const startDate = parseDate(record.start_date);
  if (!categoryId || !accountId || !amount || !startDate) {
    return null;
  }

  let description: string | null = null;
  if ("description" in record) {
    const parsed = parseDescription(record.description);
    if (!parsed.ok) {
      return null;
    }
    description = parsed.value;
  }

  let endDate: string | null = null;
  if ("end_date" in record) {
    const parsed = parseNullableDate(record.end_date);
    if (!parsed.ok) {
      return null;
    }
    endDate = parsed.value;
  }
  if (endDate !== null && endDate < startDate) {
    return null;
  }

  return {
    type,
    category_id: categoryId,
    account_id: accountId,
    amount,
    description,
    start_date: startDate,
    end_date: endDate,
  };
}

// Mirrors RecurringMovementUpdate: type and start_date are immutable and
// category/account/amount reject explicit nulls.
export function parseRecurringMovementUpdate(
  value: unknown,
): RecurringMovementUpdateInput | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }
  const record = value as Record<string, unknown>;
  if (hasUnknownKeys(record, UPDATE_KEYS)) {
    return null;
  }
  const input: RecurringMovementUpdateInput = {};
  if ("category_id" in record) {
    const categoryId = parseUuid(record.category_id);
    if (!categoryId) {
      return null;
    }
    input.category_id = categoryId;
  }
  if ("account_id" in record) {
    const accountId = parseUuid(record.account_id);
    if (!accountId) {
      return null;
    }
    input.account_id = accountId;
  }
  if ("amount" in record) {
    const amount = parseAmount(record.amount);
    if (!amount) {
      return null;
    }
    input.amount = amount;
  }
  if ("description" in record) {
    const parsed = parseDescription(record.description);
    if (!parsed.ok) {
      return null;
    }
    input.description = parsed.value;
  }
  if ("end_date" in record) {
    const parsed = parseNullableDate(record.end_date);
    if (!parsed.ok) {
      return null;
    }
    input.end_date = parsed.value;
  }
  if (Object.keys(input).length === 0) {
    return null;
  }
  return input;
}

// IDs come from the backend; a malformed path segment is treated as missing.
export function isRecurringMovementId(value: string): boolean {
  return UUID.test(value);
}

export function recurringMovementErrorResponse(error: unknown): Response {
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
    if (error.status === 422) {
      return Response.json({ error: "invalid_recurring" }, { status: 422 });
    }
  }
  return Response.json(
    { error: "recurring_movement_request_failed" },
    { status: 502 },
  );
}

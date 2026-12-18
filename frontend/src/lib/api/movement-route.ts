import { ApiError } from "./client";
import type { MovementInput } from "./types";

export const MAX_DESCRIPTION_LENGTH = 255;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
// Stricter than the backend: digits only, at most 2 decimals (no silent rounding).
const AMOUNT = /^\d{1,12}(\.\d{1,2})?$/;
const ZERO = /^0+(\.0{1,2})?$/;

// Mirrors the backend MovementCreate/MovementUpdate validators (UX only; the
// backend stays the authority). The amount is validated as a string, never as
// a floating-point number.
export function parseMovementInput(value: unknown): MovementInput | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }
  const {
    type,
    category_id,
    account_id,
    transfer_account_id,
    amount,
    occurred_at,
    description,
  } = value as Record<string, unknown>;

  if (type !== "income" && type !== "expense" && type !== "transfer") {
    return null;
  }
  if (typeof account_id !== "string" || !UUID.test(account_id)) {
    return null;
  }
  if (typeof amount !== "string") {
    return null;
  }
  const trimmedAmount = amount.trim();
  if (!AMOUNT.test(trimmedAmount) || ZERO.test(trimmedAmount)) {
    return null;
  }
  if (typeof occurred_at !== "string" || !DATE.test(occurred_at)) {
    return null;
  }

  let normalizedCategoryId: string | null;
  let normalizedTransferAccountId: string | null;
  if (type === "transfer") {
    if (category_id !== undefined && category_id !== null) {
      return null;
    }
    if (
      typeof transfer_account_id !== "string" ||
      !UUID.test(transfer_account_id) ||
      transfer_account_id === account_id
    ) {
      return null;
    }
    normalizedCategoryId = null;
    normalizedTransferAccountId = transfer_account_id;
  } else {
    if (typeof category_id !== "string" || !UUID.test(category_id)) {
      return null;
    }
    if (transfer_account_id !== undefined && transfer_account_id !== null) {
      return null;
    }
    normalizedCategoryId = category_id;
    normalizedTransferAccountId = null;
  }

  let normalizedDescription: string | null = null;
  if (description !== undefined && description !== null) {
    if (typeof description !== "string") {
      return null;
    }
    const trimmed = description.trim();
    if (trimmed.length > MAX_DESCRIPTION_LENGTH) {
      return null;
    }
    normalizedDescription = trimmed || null;
  }

  return {
    type,
    category_id: normalizedCategoryId,
    account_id,
    transfer_account_id: normalizedTransferAccountId,
    amount: trimmedAmount,
    occurred_at,
    description: normalizedDescription,
  };
}

// IDs come from the backend; a malformed path segment is treated as missing.
export function isMovementId(value: string): boolean {
  return UUID.test(value);
}

export function movementErrorResponse(error: unknown): Response {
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
      return Response.json({ error: "invalid_movement" }, { status: 422 });
    }
  }
  return Response.json({ error: "movement_request_failed" }, { status: 502 });
}

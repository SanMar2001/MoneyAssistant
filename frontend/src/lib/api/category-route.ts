import { ApiError } from "./client";

export const MAX_CATEGORY_NAME_LENGTH = 100;

// Mirrors the backend CategoryCreate/CategoryUpdate validator (UX only; the
// backend stays the authority).
export function parseCategoryName(value: unknown): string | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }
  const { name } = value as Record<string, unknown>;
  if (typeof name !== "string") {
    return null;
  }
  const trimmed = name.trim();
  if (!trimmed || trimmed.length > MAX_CATEGORY_NAME_LENGTH) {
    return null;
  }
  return trimmed;
}

// IDs come from the backend; a malformed path segment is treated as missing.
export function isCategoryId(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    value,
  );
}

// 409 can only mean duplicate name on create/update and "in use" on delete,
// so the caller picks the code instead of parsing the backend message.
export function categoryErrorResponse(
  error: unknown,
  conflictError: "duplicate_name" | "category_in_use",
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
      return Response.json({ error: conflictError }, { status: 409 });
    }
    if (error.status === 422) {
      return Response.json({ error: "invalid_name" }, { status: 422 });
    }
  }
  return Response.json({ error: "category_request_failed" }, { status: 502 });
}

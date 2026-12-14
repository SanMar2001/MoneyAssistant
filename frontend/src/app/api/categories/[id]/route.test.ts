import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DELETE, PATCH } from "./route";

const session = vi.hoisted(() => ({ getSessionToken: vi.fn() }));
const api = vi.hoisted(() => ({
  updateCategory: vi.fn(),
  deleteCategory: vi.fn(),
}));

vi.mock("@/lib/auth/session", () => session);
vi.mock("@/lib/api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/client")>();
  return {
    ...actual,
    updateCategory: api.updateCategory,
    deleteCategory: api.deleteCategory,
  };
});

const ORIGIN = "http://localhost:3000";
const CATEGORY_ID = "11111111-1111-1111-1111-111111111111";

function categoryRequest(
  method: "PATCH" | "DELETE",
  body?: unknown,
  id: string = CATEGORY_ID,
) {
  return new Request(`${ORIGIN}/api/categories/${id}`, {
    method,
    headers: { "Content-Type": "application/json", Origin: ORIGIN },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

const context = { params: Promise.resolve({ id: CATEGORY_ID }) };

describe("PATCH /api/categories/[id]", () => {
  beforeEach(() => {
    session.getSessionToken.mockReset();
    api.updateCategory.mockReset();
    session.getSessionToken.mockResolvedValue("session-token");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("rejects a missing Origin", async () => {
    const request = new Request(`${ORIGIN}/api/categories/${CATEGORY_ID}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Food" }),
    });

    const response = await PATCH(request, context);

    expect(response.status).toBe(403);
    expect(api.updateCategory).not.toHaveBeenCalled();
  });

  it("rejects an invalid name locally", async () => {
    const response = await PATCH(categoryRequest("PATCH", { name: "  " }), context);

    expect(response.status).toBe(422);
    expect(api.updateCategory).not.toHaveBeenCalled();
  });

  it("treats a malformed id as not found without calling the backend", async () => {
    const response = await PATCH(
      categoryRequest("PATCH", { name: "Food" }, "not-a-uuid"),
      { params: Promise.resolve({ id: "not-a-uuid" }) },
    );

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({ error: "not_found" });
    expect(api.updateCategory).not.toHaveBeenCalled();
  });

  it("updates the category with the trimmed name", async () => {
    const category = { id: CATEGORY_ID, name: "Groceries" };
    api.updateCategory.mockResolvedValue(category);

    const response = await PATCH(
      categoryRequest("PATCH", { name: " Groceries " }),
      context,
    );

    expect(response.status).toBe(200);
    expect(api.updateCategory).toHaveBeenCalledWith(
      "session-token",
      CATEGORY_ID,
      "Groceries",
    );
    await expect(response.json()).resolves.toEqual({ category });
  });

  it("translates a duplicate-name 409", async () => {
    const { ApiError } = await import("@/lib/api/client");
    api.updateCategory.mockRejectedValue(
      new ApiError("http", 409, "conflict"),
    );

    const response = await PATCH(
      categoryRequest("PATCH", { name: "Food" }),
      context,
    );

    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toEqual({
      error: "duplicate_name",
    });
  });

  it("translates a 404 without leaking details", async () => {
    const { ApiError } = await import("@/lib/api/client");
    api.updateCategory.mockRejectedValue(
      new ApiError("http", 404, "not found"),
    );

    const response = await PATCH(
      categoryRequest("PATCH", { name: "Food" }),
      context,
    );

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({ error: "not_found" });
  });
});

describe("DELETE /api/categories/[id]", () => {
  beforeEach(() => {
    session.getSessionToken.mockReset();
    api.deleteCategory.mockReset();
    session.getSessionToken.mockResolvedValue("session-token");
  });

  it("rejects a missing Origin", async () => {
    const request = new Request(`${ORIGIN}/api/categories/${CATEGORY_ID}`, {
      method: "DELETE",
    });

    const response = await DELETE(request, context);

    expect(response.status).toBe(403);
    expect(api.deleteCategory).not.toHaveBeenCalled();
  });

  it("returns 401 without a session cookie", async () => {
    session.getSessionToken.mockResolvedValue(null);

    const response = await DELETE(categoryRequest("DELETE"), context);

    expect(response.status).toBe(401);
    expect(api.deleteCategory).not.toHaveBeenCalled();
  });

  it("treats a malformed id as not found without calling the backend", async () => {
    const response = await DELETE(
      categoryRequest("DELETE", undefined, "not-a-uuid"),
      { params: Promise.resolve({ id: "not-a-uuid" }) },
    );

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({ error: "not_found" });
    expect(api.deleteCategory).not.toHaveBeenCalled();
  });

  it("deletes the category", async () => {
    api.deleteCategory.mockResolvedValue(undefined);

    const response = await DELETE(categoryRequest("DELETE"), context);

    expect(response.status).toBe(204);
    expect(api.deleteCategory).toHaveBeenCalledWith(
      "session-token",
      CATEGORY_ID,
    );
  });

  it("translates an in-use 409", async () => {
    const { ApiError } = await import("@/lib/api/client");
    api.deleteCategory.mockRejectedValue(
      new ApiError("http", 409, "conflict"),
    );

    const response = await DELETE(categoryRequest("DELETE"), context);

    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toEqual({
      error: "category_in_use",
    });
  });
});

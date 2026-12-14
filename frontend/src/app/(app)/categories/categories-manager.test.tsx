import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CategoriesManager } from "./categories-manager";

const navigation = vi.hoisted(() => ({
  refresh: vi.fn(),
  replace: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => navigation,
}));

const food = { id: "11111111-1111-1111-1111-111111111111", name: "Food" };

function renderManager(categories = [food]) {
  render(<CategoriesManager categories={categories} />);
}

function createField() {
  return screen.getByLabelText("Category name");
}

describe("CategoriesManager", () => {
  beforeEach(() => {
    navigation.refresh.mockReset();
    navigation.replace.mockReset();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("shows an empty state and the creation form with no categories", () => {
    renderManager([]);

    expect(screen.getByText("No categories yet")).toBeInTheDocument();
    expect(createField()).toBeInTheDocument();
  });

  it("validates a blank name without calling the server", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    renderManager();
    fireEvent.change(createField(), { target: { value: "   " } });
    fireEvent.click(screen.getByRole("button", { name: "Create category" }));

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Enter a category name.",
    );
    expect(createField()).toHaveAttribute("aria-invalid", "true");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects names longer than 100 characters locally", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    renderManager();
    fireEvent.change(createField(), { target: { value: "a".repeat(101) } });
    fireEvent.click(screen.getByRole("button", { name: "Create category" }));

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Use at most 100 characters.",
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("creates a category with the trimmed name and refreshes", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(Response.json({ category: food }, { status: 201 }));
    vi.stubGlobal("fetch", fetchMock);

    renderManager();
    fireEvent.change(createField(), { target: { value: "  Food  " } });
    fireEvent.click(screen.getByRole("button", { name: "Create category" }));

    await waitFor(() => {
      expect(navigation.refresh).toHaveBeenCalledOnce();
    });
    expect(fetchMock).toHaveBeenCalledWith("/api/categories", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Food" }),
    });
    expect(createField()).toHaveValue("");
  });

  it("shows the duplicate-name 409 explicitly", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        Response.json({ error: "duplicate_name" }, { status: 409 }),
      ),
    );

    renderManager();
    fireEvent.change(createField(), { target: { value: "Food" } });
    fireEvent.click(screen.getByRole("button", { name: "Create category" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "A category with this name already exists.",
    );
    expect(navigation.refresh).not.toHaveBeenCalled();
  });

  it("redirects to the expired-session route on 401", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        Response.json({ error: "unauthorized" }, { status: 401 }),
      ),
    );

    renderManager();
    fireEvent.change(createField(), { target: { value: "Food" } });
    fireEvent.click(screen.getByRole("button", { name: "Create category" }));

    await waitFor(() => {
      expect(navigation.replace).toHaveBeenCalledWith("/api/session/expired");
    });
  });

  it("renames a category from the row edit form", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(Response.json({ category: food }));
    vi.stubGlobal("fetch", fetchMock);

    renderManager();
    fireEvent.click(screen.getByRole("button", { name: "Edit Food" }));

    const field = screen.getByLabelText("New name for Food");
    expect(field).toHaveFocus();
    fireEvent.change(field, { target: { value: "  Groceries " } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => {
      expect(navigation.refresh).toHaveBeenCalledOnce();
    });
    expect(fetchMock).toHaveBeenCalledWith(`/api/categories/${food.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Groceries" }),
    });
    expect(
      screen.queryByLabelText("New name for Food"),
    ).not.toBeInTheDocument();
  });

  it("shows the duplicate-name 409 while renaming", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        Response.json({ error: "duplicate_name" }, { status: 409 }),
      ),
    );

    renderManager();
    fireEvent.click(screen.getByRole("button", { name: "Edit Food" }));
    fireEvent.change(screen.getByLabelText("New name for Food"), {
      target: { value: "Groceries" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "A category with this name already exists.",
    );
  });

  it("requires confirmation before deleting and can be cancelled", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    renderManager();
    fireEvent.click(screen.getByRole("button", { name: "Delete Food" }));

    expect(
      screen.getByText("Delete “Food”? This cannot be undone."),
    ).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Keep category" }));
    expect(
      screen.queryByText("Delete “Food”? This cannot be undone."),
    ).not.toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("deletes after confirmation and refreshes", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);

    renderManager();
    fireEvent.click(screen.getByRole("button", { name: "Delete Food" }));
    fireEvent.click(screen.getByRole("button", { name: "Yes, delete" }));

    await waitFor(() => {
      expect(navigation.refresh).toHaveBeenCalledOnce();
    });
    expect(fetchMock).toHaveBeenCalledWith(`/api/categories/${food.id}`, {
      method: "DELETE",
    });
  });

  it("shows the in-use 409 instead of removing the row", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        Response.json({ error: "category_in_use" }, { status: 409 }),
      ),
    );

    renderManager();
    fireEvent.click(screen.getByRole("button", { name: "Delete Food" }));
    fireEvent.click(screen.getByRole("button", { name: "Yes, delete" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "has movements and cannot be deleted",
    );
    expect(navigation.refresh).not.toHaveBeenCalled();
    expect(screen.getByText("Food")).toBeInTheDocument();
  });

  it("shows a 403 as an authorization error, not an empty list", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        Response.json({ error: "forbidden" }, { status: 403 }),
      ),
    );

    renderManager();
    fireEvent.click(screen.getByRole("button", { name: "Delete Food" }));
    fireEvent.click(screen.getByRole("button", { name: "Yes, delete" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "do not have permission",
    );
  });

  it("reports network failures clearly", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("down")));

    renderManager();
    fireEvent.change(createField(), { target: { value: "Food" } });
    fireEvent.click(screen.getByRole("button", { name: "Create category" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Could not reach the server",
    );
  });
});

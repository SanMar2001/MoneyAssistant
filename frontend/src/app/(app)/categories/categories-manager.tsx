"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/button";
import { EmptyState } from "@/components/states";
import { TextField } from "@/components/text-field";
import type { Category } from "@/lib/api/types";

const MAX_NAME_LENGTH = 100;

const ERROR_MESSAGES: Record<string, string> = {
  duplicate_name: "A category with this name already exists.",
  category_in_use:
    "This category has movements and cannot be deleted. Remove or move its movements first.",
  invalid_name: "Enter a name of 1–100 characters.",
  forbidden: "You do not have permission to change categories (403).",
  forbidden_origin:
    "This request was blocked for security reasons. Reload the page and try again.",
  not_found: "That category no longer exists. Reload the page.",
  upstream_timeout: "The server took too long to respond. Try again.",
  upstream_unavailable: "The server is unavailable. Try again shortly.",
};

type ApiResult = { ok: true } | { ok: false; status: number; message: string };

async function callApi(url: string, method: string, body?: unknown): Promise<ApiResult> {
  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    return {
      ok: false,
      status: 0,
      message: "Could not reach the server. Check your connection and try again.",
    };
  }

  if (response.ok) {
    return { ok: true };
  }

  let code = "";
  try {
    const payload = (await response.json()) as { error?: unknown };
    code = typeof payload.error === "string" ? payload.error : "";
  } catch {
    code = "";
  }

  return {
    ok: false,
    status: response.status,
    message: ERROR_MESSAGES[code] ?? "Could not save the change. Try again.",
  };
}

function nameError(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) {
    return "Enter a category name.";
  }
  if (trimmed.length > MAX_NAME_LENGTH) {
    return `Use at most ${MAX_NAME_LENGTH} characters.`;
  }
  return null;
}

export function CategoriesManager({ categories }: { categories: Category[] }) {
  const router = useRouter();

  const [newName, setNewName] = useState("");
  const [newError, setNewError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editError, setEditError] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  function handleExpired(result: ApiResult): boolean {
    if (!result.ok && result.status === 401) {
      router.replace("/api/session/expired");
      return true;
    }
    return false;
  }

  async function handleCreate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (creating) {
      return;
    }
    const error = nameError(newName);
    if (error) {
      setNewError(error);
      return;
    }

    setNewError(null);
    setCreating(true);
    const result = await callApi("/api/categories", "POST", {
      name: newName.trim(),
    });
    setCreating(false);
    if (handleExpired(result)) {
      return;
    }
    if (!result.ok) {
      setNewError(result.message);
      return;
    }
    setNewName("");
    router.refresh();
  }

  function startEdit(category: Category) {
    setEditingId(category.id);
    setEditName(category.name);
    setEditError(null);
    setConfirmingId(null);
    setDeleteError(null);
  }

  async function handleUpdate(
    event: React.FormEvent<HTMLFormElement>,
    category: Category,
  ) {
    event.preventDefault();
    if (savingEdit) {
      return;
    }
    const error = nameError(editName);
    if (error) {
      setEditError(error);
      return;
    }

    setEditError(null);
    setSavingEdit(true);
    const result = await callApi(
      `/api/categories/${encodeURIComponent(category.id)}`,
      "PATCH",
      { name: editName.trim() },
    );
    setSavingEdit(false);
    if (handleExpired(result)) {
      return;
    }
    if (!result.ok) {
      setEditError(result.message);
      return;
    }
    setEditingId(null);
    router.refresh();
  }

  async function handleDelete(category: Category) {
    if (deleting) {
      return;
    }
    setDeleteError(null);
    setDeleting(true);
    const result = await callApi(
      `/api/categories/${encodeURIComponent(category.id)}`,
      "DELETE",
    );
    setDeleting(false);
    if (handleExpired(result)) {
      return;
    }
    if (!result.ok) {
      setDeleteError(result.message);
      return;
    }
    setConfirmingId(null);
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-8">
      <section
        aria-labelledby="new-category-heading"
        className="flex flex-col gap-3"
      >
        <h2 className="text-lg font-semibold" id="new-category-heading">
          New category
        </h2>
        <form className="flex flex-col gap-3" noValidate onSubmit={handleCreate}>
          <TextField
            error={newError ?? undefined}
            hint="1–100 characters; leading and trailing spaces are ignored."
            id="new-category-name"
            label="Category name"
            maxLength={MAX_NAME_LENGTH}
            name="name"
            onChange={(event) => setNewName(event.target.value)}
            value={newName}
          />
          <div>
            <Button disabled={creating} type="submit">
              {creating ? "Creating…" : "Create category"}
            </Button>
          </div>
        </form>
      </section>

      <section
        aria-labelledby="category-list-heading"
        className="flex flex-col gap-3"
      >
        <h2 className="text-lg font-semibold" id="category-list-heading">
          Your categories
        </h2>
        {categories.length === 0 ? (
          <EmptyState
            description="Create a category above to organize your movements."
            title="No categories yet"
          />
        ) : (
          <ul className="flex flex-col gap-2">
            {categories.map((category) => {
              const editing = editingId === category.id;
              const confirming = confirmingId === category.id;
              return (
                <li
                  className="rounded border border-zinc-200 p-3 dark:border-zinc-800"
                  key={category.id}
                >
                  {editing ? (
                    <form
                      className="flex flex-col gap-3"
                      noValidate
                      onSubmit={(event) => handleUpdate(event, category)}
                    >
                      <TextField
                        autoFocus
                        error={editError ?? undefined}
                        id={`edit-category-${category.id}`}
                        label={`New name for ${category.name}`}
                        maxLength={MAX_NAME_LENGTH}
                        name="name"
                        onChange={(event) => setEditName(event.target.value)}
                        value={editName}
                      />
                      <div className="flex flex-wrap gap-2">
                        <Button disabled={savingEdit} type="submit">
                          {savingEdit ? "Saving…" : "Save"}
                        </Button>
                        <Button
                          onClick={() => setEditingId(null)}
                          variant="secondary"
                        >
                          Cancel
                        </Button>
                      </div>
                    </form>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span>{category.name}</span>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          aria-label={`Edit ${category.name}`}
                          onClick={() => startEdit(category)}
                          variant="secondary"
                        >
                          Edit
                        </Button>
                        <Button
                          aria-label={`Delete ${category.name}`}
                          onClick={() => {
                            setConfirmingId(category.id);
                            setDeleteError(null);
                            setEditingId(null);
                          }}
                          variant="secondary"
                        >
                          Delete
                        </Button>
                      </div>
                    </div>
                  )}

                  {confirming && !editing ? (
                    <div className="mt-3 flex flex-col gap-2 border-t border-zinc-200 pt-3 dark:border-zinc-800">
                      <p>Delete “{category.name}”? This cannot be undone.</p>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          disabled={deleting}
                          onClick={() => handleDelete(category)}
                        >
                          {deleting ? "Deleting…" : "Yes, delete"}
                        </Button>
                        <Button
                          onClick={() => setConfirmingId(null)}
                          variant="secondary"
                        >
                          Keep category
                        </Button>
                      </div>
                    </div>
                  ) : null}

                  {deleteError && confirming ? (
                    <p
                      className="mt-2 text-sm text-red-600 dark:text-red-400"
                      role="alert"
                    >
                      {deleteError}
                    </p>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

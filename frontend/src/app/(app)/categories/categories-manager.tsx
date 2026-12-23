"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/button";
import { EmptyState } from "@/components/states";
import { TextField } from "@/components/text-field";
import { callApi, type ApiResult } from "@/lib/api/browser";
import type { Category } from "@/lib/api/types";
import { errorText, type Messages } from "@/lib/i18n";
import { useMessages } from "@/lib/i18n/client";

const MAX_NAME_LENGTH = 100;

type ErrorKey =
  | keyof Messages["common"]["errors"]
  | keyof Messages["categories"]["errors"];

// Error code from the Route Handler; the text is chosen when rendering.
function codeFor(result: Extract<ApiResult, { ok: false }>): string {
  return result.code || "fallback";
}

function nameError(value: string): ErrorKey | null {
  const trimmed = value.trim();
  if (!trimmed) {
    return "nameRequired";
  }
  if (trimmed.length > MAX_NAME_LENGTH) {
    return "nameTooLong";
  }
  return null;
}

export function CategoriesManager({ categories }: { categories: Category[] }) {
  const router = useRouter();
  const { common, categories: t } = useMessages();
  const errors = { ...common.errors, ...t.errors };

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
      setNewError(codeFor(result));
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
      setEditError(codeFor(result));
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
      setDeleteError(codeFor(result));
      return;
    }
    setConfirmingId(null);
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-14">
      <section
        aria-labelledby="new-category-heading"
        className="flex flex-col gap-4"
      >
        <h2 className="heading" id="new-category-heading">
          {t.newHeading}
        </h2>
        <form className="flex flex-col gap-4" noValidate onSubmit={handleCreate}>
          <TextField
            error={newError !== null ? errorText(errors, newError) : undefined}
            hint={common.nameHint}
            id="new-category-name"
            label={t.name}
            maxLength={MAX_NAME_LENGTH}
            name="name"
            onChange={(event) => setNewName(event.target.value)}
            value={newName}
          />
          <div>
            <Button disabled={creating} type="submit">
              {creating ? common.creating : t.create}
            </Button>
          </div>
        </form>
      </section>

      <section
        aria-labelledby="category-list-heading"
        className="flex flex-col gap-4"
      >
        <h2 className="heading" id="category-list-heading">
          {t.listHeading}
        </h2>
        {categories.length === 0 ? (
          <EmptyState
            description={t.emptyDescription}
            title={common.noCategoriesTitle}
          />
        ) : (
          <ul className="rows">
            {categories.map((category) => {
              const editing = editingId === category.id;
              const confirming = confirmingId === category.id;
              return (
                <li
                  className="py-4"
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
                        error={editError !== null ? errorText(errors, editError) : undefined}
                        id={`edit-category-${category.id}`}
                        label={common.newNameFor(category.name)}
                        maxLength={MAX_NAME_LENGTH}
                        name="name"
                        onChange={(event) => setEditName(event.target.value)}
                        value={editName}
                      />
                      <div className="flex flex-wrap gap-2">
                        <Button disabled={savingEdit} type="submit">
                          {savingEdit ? common.saving : common.save}
                        </Button>
                        <Button
                          onClick={() => setEditingId(null)}
                          variant="secondary"
                        >
                          {common.cancel}
                        </Button>
                      </div>
                    </form>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span>{category.name}</span>
                      <div className="-mr-3 ml-auto flex flex-wrap">
                        <Button
                          aria-label={common.editItem(category.name)}
                          onClick={() => startEdit(category)}
                          variant="ghost"
                        >
                          {common.edit}
                        </Button>
                        <Button
                          aria-label={common.deleteItem(category.name)}
                          onClick={() => {
                            setConfirmingId(category.id);
                            setDeleteError(null);
                            setEditingId(null);
                          }}
                          variant="ghost"
                        >
                          {common.delete}
                        </Button>
                      </div>
                    </div>
                  )}

                  {confirming && !editing ? (
                    <div className="mt-3 flex flex-col gap-3 bg-panel p-4">
                      <p>{common.confirmDeleteItem(category.name)}</p>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          disabled={deleting}
                          onClick={() => handleDelete(category)}
                          variant="danger"
                        >
                          {deleting ? common.deleting : common.confirmDelete}
                        </Button>
                        <Button
                          onClick={() => setConfirmingId(null)}
                          variant="secondary"
                        >
                          {t.keep}
                        </Button>
                      </div>
                    </div>
                  ) : null}

                  {deleteError && confirming ? (
                    <p
                      className="mt-2 text-sm font-medium text-danger"
                      role="alert"
                    >
                      {errorText(errors, deleteError)}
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

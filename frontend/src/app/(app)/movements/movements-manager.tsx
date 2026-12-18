"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/button";
import { SelectField } from "@/components/select-field";
import { EmptyState } from "@/components/states";
import { TextField } from "@/components/text-field";
import { callApi, type ApiResult } from "@/lib/api/browser";
import type {
  Account,
  Category,
  Movement,
  MovementInput,
  MovementType,
} from "@/lib/api/types";

const MAX_DESCRIPTION_LENGTH = 255;
const AMOUNT = /^\d{1,12}(\.\d{1,2})?$/;
const ZERO = /^0+(\.0{1,2})?$/;

const ERROR_MESSAGES: Record<string, string> = {
  invalid_movement:
    "The server rejected the movement. Check the amount, date, and category.",
  network: "Could not reach the server. Check your connection and try again.",
  forbidden: "You do not have permission to change movements (403).",
  forbidden_origin:
    "This request was blocked for security reasons. Reload the page and try again.",
  not_found: "That movement no longer exists. Reload the page.",
  duplicate_account: "An account with that name already exists.",
  upstream_timeout: "The server took too long to respond. Try again.",
  upstream_unavailable: "The server is unavailable. Try again shortly.",
};

type FormErrors = Partial<
  Record<
    | "type"
    | "category"
    | "account"
    | "transferAccount"
    | "amount"
    | "date"
    | "description",
    string
  >
>;

function messageFor(result: Extract<ApiResult, { ok: false }>): string {
  return ERROR_MESSAGES[result.code] ?? "Could not save the movement. Try again.";
}

function amountError(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) {
    return "Enter an amount.";
  }
  if (trimmed.startsWith("-")) {
    return "Enter an amount greater than 0.";
  }
  if (!AMOUNT.test(trimmed)) {
    return /^\d{1,12}\.\d{3,}$/.test(trimmed)
      ? "Use at most 2 decimal places."
      : "Use digits with up to 2 decimals, for example 12.50.";
  }
  if (ZERO.test(trimmed)) {
    return "Enter an amount greater than 0.";
  }
  return null;
}

function validateForm(
  type: MovementType,
  categoryId: string,
  accountId: string,
  transferAccountId: string,
  amount: string,
  date: string,
  description: string,
): FormErrors {
  const errors: FormErrors = {};
  if (type !== "income" && type !== "expense" && type !== "transfer") {
    errors.type = "Choose a type.";
  }
  if (type === "transfer") {
    if (!accountId) {
      errors.account = "Choose a source account.";
    }
    if (!transferAccountId) {
      errors.transferAccount = "Choose a destination account.";
    } else if (transferAccountId === accountId) {
      errors.transferAccount = "Choose two different accounts.";
    }
  } else {
    if (!categoryId) {
      errors.category = "Choose a category.";
    }
    if (!accountId) {
      errors.account = "Choose an account.";
    }
  }
  const amountMessage = amountError(amount);
  if (amountMessage) {
    errors.amount = amountMessage;
  }
  if (!date) {
    errors.date = "Choose a date.";
  } else if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    errors.date = "Use a date in YYYY-MM-DD format.";
  }
  if (description.trim().length > MAX_DESCRIPTION_LENGTH) {
    errors.description = `Use at most ${MAX_DESCRIPTION_LENGTH} characters.`;
  }
  return errors;
}

interface MovementsManagerProps {
  categories: Category[];
  accounts: Account[];
  defaultDate: string;
  movements: Movement[];
}

export function MovementsManager({
  categories,
  accounts,
  defaultDate,
  movements,
}: MovementsManagerProps) {
  const router = useRouter();
  const firstCategoryId = categories[0]?.id ?? "";
  const firstAccountId = accounts[0]?.id ?? "";
  const firstTransferAccountId =
    accounts.find((account) => account.id !== firstAccountId)?.id ?? "";

  const [editingId, setEditingId] = useState<string | null>(null);
  const [type, setType] = useState<MovementType>("income");
  const [categoryId, setCategoryId] = useState(firstCategoryId);
  const [accountId, setAccountId] = useState(firstAccountId);
  const [transferAccountId, setTransferAccountId] = useState(
    firstTransferAccountId,
  );
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(defaultDate);
  const [description, setDescription] = useState("");
  const [fieldErrors, setFieldErrors] = useState<FormErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [filterFrom, setFilterFrom] = useState("");
  const [filterTo, setFilterTo] = useState("");
  const [filterCategory, setFilterCategory] = useState("");
  const [filterType, setFilterType] = useState("");

  const categoryNames = new Map(
    categories.map((category) => [category.id, category.name]),
  );
  const accountNames = new Map(
    accounts.map((account) => [account.id, account.name]),
  );

  function handleExpired(result: ApiResult): boolean {
    if (!result.ok && result.status === 401) {
      router.replace("/api/session/expired");
      return true;
    }
    return false;
  }

  function resetForm() {
    setEditingId(null);
    setType("income");
    setCategoryId(firstCategoryId);
    setAccountId(firstAccountId);
    setTransferAccountId(firstTransferAccountId);
    setAmount("");
    setDate(defaultDate);
    setDescription("");
    setFieldErrors({});
    setFormError(null);
  }

  function startEdit(movement: Movement) {
    const nextAccountId = accounts.some(
      (account) => account.id === movement.account_id,
    )
      ? movement.account_id
      : firstAccountId;
    setEditingId(movement.id);
    setType(movement.type);
    setCategoryId(
      movement.category_id && categoryNames.has(movement.category_id)
        ? movement.category_id
        : firstCategoryId,
    );
    setAccountId(nextAccountId);
    setTransferAccountId(
      movement.type === "transfer" &&
        movement.transfer_account_id &&
        accounts.some((account) => account.id === movement.transfer_account_id)
        ? movement.transfer_account_id
        : accounts.find((account) => account.id !== nextAccountId)?.id ?? "",
    );
    setAmount(movement.amount);
    setDate(movement.occurred_at);
    setDescription(movement.description ?? "");
    setFieldErrors({});
    setFormError(null);
    setConfirmingId(null);
    setDeleteError(null);
  }

  function handleTypeChange(nextType: MovementType) {
    setType(nextType);
    setFieldErrors((current) => {
      const next = { ...current };
      delete next.type;
      delete next.category;
      delete next.transferAccount;
      return next;
    });
    if (nextType === "transfer") {
      setCategoryId("");
      if (!transferAccountId || transferAccountId === accountId) {
        setTransferAccountId(
          accounts.find((account) => account.id !== accountId)?.id ?? "",
        );
      }
    } else if (!categoryId) {
      setCategoryId(firstCategoryId);
    }
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) {
      return;
    }

    const errors = validateForm(
      type,
      categoryId,
      accountId,
      transferAccountId,
      amount,
      date,
      description,
    );
    setFieldErrors(errors);
    setFormError(null);
    if (Object.keys(errors).length > 0) {
      return;
    }

    const input: MovementInput =
      type === "transfer"
        ? {
            type,
            category_id: null,
            account_id: accountId,
            transfer_account_id: transferAccountId,
            amount: amount.trim(),
            occurred_at: date,
            description: description.trim() || null,
          }
        : {
            type,
            category_id: categoryId,
            account_id: accountId,
            transfer_account_id: null,
            amount: amount.trim(),
            occurred_at: date,
            description: description.trim() || null,
          };

    setSaving(true);
    const result = await callApi(
      editingId
        ? `/api/movements/${encodeURIComponent(editingId)}`
        : "/api/movements",
      editingId ? "PATCH" : "POST",
      input,
    );
    setSaving(false);
    if (handleExpired(result)) {
      return;
    }
    if (!result.ok) {
      setFormError(messageFor(result));
      return;
    }
    resetForm();
    router.refresh();
  }

  async function handleDelete(id: string) {
    if (deleting) {
      return;
    }
    setDeleteError(null);
    setDeleting(true);
    const result = await callApi(
      `/api/movements/${encodeURIComponent(id)}`,
      "DELETE",
    );
    setDeleting(false);
    if (handleExpired(result)) {
      return;
    }
    if (!result.ok) {
      setDeleteError(messageFor(result));
      return;
    }
    setConfirmingId(null);
    if (editingId === id) {
      resetForm();
    }
    router.refresh();
  }

  if (categories.length === 0) {
    return (
      <EmptyState
        description={
          <>
            You need at least one category before recording movements.{" "}
            <Link
              className="font-medium underline decoration-2 underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-900 dark:focus-visible:outline-zinc-100"
              href="/categories"
            >
              Create a category
            </Link>
            .
          </>
        }
        title="No categories yet"
      />
    );
  }

  if (accounts.length === 0) {
    return (
      <EmptyState
        description={
          <>
            You need at least one account before recording movements.{" "}
            <Link
              className="font-medium underline decoration-2 underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-900 dark:focus-visible:outline-zinc-100"
              href="/accounts"
            >
              Manage accounts
            </Link>
            .
          </>
        }
        title="No accounts yet"
      />
    );
  }

  const filtersActive = Boolean(
    filterFrom || filterTo || filterCategory || filterType,
  );
  const visibleMovements = movements.filter((movement) => {
    if (filterFrom && movement.occurred_at < filterFrom) {
      return false;
    }
    if (filterTo && movement.occurred_at > filterTo) {
      return false;
    }
    if (filterCategory && movement.category_id !== filterCategory) {
      return false;
    }
    if (filterType && movement.type !== filterType) {
      return false;
    }
    return true;
  });

  function clearFilters() {
    setFilterFrom("");
    setFilterTo("");
    setFilterCategory("");
    setFilterType("");
  }

  const isTransfer = type === "transfer";
  const editingTransfer = editingId !== null && type === "transfer";

  return (
    <div className="flex flex-col gap-8">
      <section
        aria-labelledby="movement-form-heading"
        className="flex flex-col gap-3"
      >
        <h2 className="text-lg font-semibold" id="movement-form-heading">
          {editingId ? "Edit movement" : "New movement"}
        </h2>
        <form
          className="flex flex-col gap-3"
          key={editingId ?? "new"}
          noValidate
          onSubmit={handleSubmit}
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <SelectField
              autoFocus={editingId !== null}
              disabled={editingTransfer}
              error={fieldErrors.type}
              hint={
                editingTransfer
                  ? "Transfer type cannot be changed."
                  : undefined
              }
              id="movement-type"
              label="Type"
              name="type"
              onChange={(event) =>
                handleTypeChange(event.target.value as MovementType)
              }
              value={type}
            >
              {editingTransfer ? (
                <option value="transfer">Transfer</option>
              ) : editingId ? (
                <>
                  <option value="income">Income</option>
                  <option value="expense">Expense</option>
                </>
              ) : (
                <>
                  <option value="income">Income</option>
                  <option value="expense">Expense</option>
                  <option value="transfer">Transfer</option>
                </>
              )}
            </SelectField>
            <SelectField
              error={fieldErrors.account}
              id="movement-account"
              label={isTransfer ? "From account" : "Account"}
              name="account_id"
              onChange={(event) => setAccountId(event.target.value)}
              value={accountId}
            >
              {accounts.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.name}{account.is_default ? " (default)" : ""}
                </option>
              ))}
            </SelectField>
            {isTransfer ? (
              <SelectField
                error={fieldErrors.transferAccount}
                id="movement-transfer-account"
                label="To account"
                name="transfer_account_id"
                onChange={(event) =>
                  setTransferAccountId(event.target.value)
                }
                value={transferAccountId}
              >
                <option value="">Choose an account</option>
                {accounts.map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.name}
                    {account.is_default ? " (default)" : ""}
                  </option>
                ))}
              </SelectField>
            ) : (
              <SelectField
                error={fieldErrors.category}
                id="movement-category"
                label="Category"
                name="category_id"
                onChange={(event) => setCategoryId(event.target.value)}
                value={categoryId}
              >
                {categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </SelectField>
            )}
            <TextField
              error={fieldErrors.amount}
              hint="Exact decimal, up to 2 places. Currency: COP."
              id="movement-amount"
              inputMode="decimal"
              label="Amount"
              name="amount"
              onChange={(event) => setAmount(event.target.value)}
              value={amount}
            />
            <TextField
              error={fieldErrors.date}
              id="movement-date"
              label="Date"
              name="occurred_at"
              onChange={(event) => setDate(event.target.value)}
              type="date"
              value={date}
            />
          </div>
          <TextField
            error={fieldErrors.description}
            id="movement-description"
            label="Description (optional)"
            maxLength={MAX_DESCRIPTION_LENGTH}
            name="description"
            onChange={(event) => setDescription(event.target.value)}
            value={description}
          />
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Accounts are managed separately.{" "}
            <Link
              className="font-medium underline decoration-2 underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-900 dark:focus-visible:outline-zinc-100"
              href="/accounts"
            >
              Manage accounts
            </Link>
            .
          </p>
          {formError ? (
            <p className="text-sm text-red-600 dark:text-red-400" role="alert">
              {formError}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Button disabled={saving} type="submit">
              {saving
                ? "Saving…"
                : editingId
                  ? "Save changes"
                  : "Add movement"}
            </Button>
            {editingId ? (
              <Button onClick={resetForm} variant="secondary">
                Cancel
              </Button>
            ) : null}
          </div>
        </form>
      </section>

      <section aria-labelledby="movement-filters-heading" className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold" id="movement-filters-heading">
          Filters
        </h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <TextField
            id="filter-from"
            label="From date"
            onChange={(event) => setFilterFrom(event.target.value)}
            type="date"
            value={filterFrom}
          />
          <TextField
            id="filter-to"
            label="To date"
            onChange={(event) => setFilterTo(event.target.value)}
            type="date"
            value={filterTo}
          />
          <SelectField
            id="filter-category"
            label="Filter by category"
            onChange={(event) => setFilterCategory(event.target.value)}
            value={filterCategory}
          >
            <option value="">All categories</option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </SelectField>
          <SelectField
            id="filter-type"
            label="Filter by type"
            onChange={(event) => setFilterType(event.target.value)}
            value={filterType}
          >
            <option value="">All types</option>
            <option value="income">Income</option>
            <option value="expense">Expense</option>
            <option value="transfer">Transfer</option>
          </SelectField>
        </div>
      </section>

      <section
        aria-labelledby="movement-list-heading"
        className="flex flex-col gap-3"
      >
        <h2 className="text-lg font-semibold" id="movement-list-heading">
          Your movements
        </h2>
        {movements.length === 0 ? (
          <EmptyState
            description="Record your first income or expense with the form above."
            title="No movements yet"
          />
        ) : visibleMovements.length === 0 ? (
          <>
            <EmptyState
              description="Try a different date range, category, or type."
              title="No movements match these filters"
            />
            <div>
              <Button onClick={clearFilters} variant="secondary">
                Clear filters
              </Button>
            </div>
          </>
        ) : (
          <ul className="flex flex-col gap-2">
            {visibleMovements.map((movement) => {
              const isMovementTransfer = movement.type === "transfer";
              const typeLabel =
                movement.type === "income"
                  ? "Income"
                  : movement.type === "expense"
                    ? "Expense"
                    : "Transfer";
              const sourceName =
                accountNames.get(movement.account_id) ?? "Unknown account";
              const destinationName = movement.transfer_account_id
                ? accountNames.get(movement.transfer_account_id) ??
                  "Unknown account"
                : "Unknown account";
              const categoryName = movement.category_id
                ? categoryNames.get(movement.category_id) ?? "Unknown category"
                : "Unknown category";
              const rowLabel = isMovementTransfer
                ? `${sourceName} to ${destinationName} ${movement.amount} on ${movement.occurred_at}`
                : `${categoryName} ${movement.amount} on ${movement.occurred_at}`;
              const heading = isMovementTransfer
                ? `${typeLabel} · ${sourceName} → ${destinationName}`
                : `${typeLabel} · ${categoryName}`;
              const confirming = confirmingId === movement.id;
              return (
                <li
                  className="rounded border border-zinc-200 p-3 dark:border-zinc-800"
                  key={movement.id}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex flex-col gap-1">
                      <p className="font-medium">{heading}</p>
                      <p className="text-sm text-zinc-600 dark:text-zinc-400">
                        {isMovementTransfer
                          ? movement.occurred_at
                          : `${sourceName} · ${movement.occurred_at}`}
                        {movement.description
                          ? ` · ${movement.description}`
                          : ""}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium tabular-nums">
                        {movement.amount} {movement.currency}
                      </span>
                      <Button
                        aria-label={`Edit ${rowLabel}`}
                        onClick={() => startEdit(movement)}
                        variant="secondary"
                      >
                        Edit
                      </Button>
                      <Button
                        aria-label={`Delete ${rowLabel}`}
                        onClick={() => {
                          setConfirmingId(movement.id);
                          setDeleteError(null);
                        }}
                        variant="secondary"
                      >
                        Delete
                      </Button>
                    </div>
                  </div>

                  {confirming ? (
                    <div className="mt-3 flex flex-col gap-2 border-t border-zinc-200 pt-3 dark:border-zinc-800">
                      <p>
                        {isMovementTransfer
                          ? `Delete this transfer of ${movement.amount} ${movement.currency} from ${sourceName} to ${destinationName}? It will be removed from your movements.`
                          : `Delete this movement of ${movement.amount} ${movement.currency} in ${categoryName}? It will be removed from your movements.`}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          disabled={deleting}
                          onClick={() => handleDelete(movement.id)}
                        >
                          {deleting ? "Deleting…" : "Yes, delete"}
                        </Button>
                        <Button
                          onClick={() => setConfirmingId(null)}
                          variant="secondary"
                        >
                          Keep movement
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
        {filtersActive && visibleMovements.length > 0 ? (
          <div>
            <Button onClick={clearFilters} variant="secondary">
              Clear filters
            </Button>
          </div>
        ) : null}
      </section>
    </div>
  );
}

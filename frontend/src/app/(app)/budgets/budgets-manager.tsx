"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/button";
import { SelectField } from "@/components/select-field";
import { EmptyState } from "@/components/states";
import { TextField } from "@/components/text-field";
import { callApi, type ApiResult } from "@/lib/api/browser";
import type { Budget, Category } from "@/lib/api/types";

const PERIOD = /^\d{4}-(0[1-9]|1[0-2])$/;
const AMOUNT = /^\d{1,12}(\.\d{1,2})?$/;
const ZERO = /^0+(\.0{1,2})?$/;

const ERROR_MESSAGES: Record<string, string> = {
  duplicate_budget: "A budget already exists for this category and month.",
  invalid_budget: "Check the category, month, and amount.",
  network: "Could not reach the server. Check your connection and try again.",
  forbidden: "You do not have permission to change budgets (403).",
  forbidden_origin:
    "This request was blocked for security reasons. Reload the page and try again.",
  not_found: "That budget no longer exists. Reload the page.",
  upstream_timeout: "The server took too long to respond. Try again.",
  upstream_unavailable: "The server is unavailable. Try again shortly.",
};

type FieldErrors = Partial<Record<"category" | "period" | "amount", string>>;

function messageFor(result: Extract<ApiResult, { ok: false }>): string {
  return ERROR_MESSAGES[result.code] ?? "Could not save the budget. Try again.";
}

function periodError(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) {
    return "Choose a month.";
  }
  if (!PERIOD.test(trimmed) || trimmed.startsWith("0000")) {
    return "Use a month in YYYY-MM format.";
  }
  return null;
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
      : "Use digits with up to 2 decimals, for example 100.00.";
  }
  if (ZERO.test(trimmed)) {
    return "Enter an amount greater than 0.";
  }
  return null;
}

interface BudgetsManagerProps {
  budgets: Budget[];
  categories: Category[];
  defaultPeriod: string;
}

export function BudgetsManager({
  budgets,
  categories,
  defaultPeriod,
}: BudgetsManagerProps) {
  const router = useRouter();
  const firstCategoryId = categories[0]?.id ?? "";
  const categoryNames = new Map(
    categories.map((category) => [category.id, category.name]),
  );

  const [editingId, setEditingId] = useState<string | null>(null);
  const [categoryId, setCategoryId] = useState(firstCategoryId);
  const [period, setPeriod] = useState(defaultPeriod);
  const [amount, setAmount] = useState("");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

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

  function resetForm() {
    setEditingId(null);
    setCategoryId(firstCategoryId);
    setPeriod(defaultPeriod);
    setAmount("");
    setFieldErrors({});
    setFormError(null);
  }

  function startEdit(budget: Budget) {
    setEditingId(budget.id);
    setCategoryId(
      categoryNames.has(budget.category_id)
        ? budget.category_id
        : firstCategoryId,
    );
    setPeriod(budget.period);
    setAmount(budget.amount);
    setFieldErrors({});
    setFormError(null);
    setConfirmingId(null);
    setDeleteError(null);
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) {
      return;
    }
    const errors: FieldErrors = {};
    if (!categoryId) {
      errors.category = "Choose a category.";
    }
    const periodMessage = periodError(period);
    if (periodMessage) {
      errors.period = periodMessage;
    }
    const amountMessage = amountError(amount);
    if (amountMessage) {
      errors.amount = amountMessage;
    }
    setFieldErrors(errors);
    setFormError(null);
    if (Object.keys(errors).length > 0) {
      return;
    }

    const body = {
      category_id: categoryId,
      period: period.trim(),
      amount: amount.trim(),
    };
    setSaving(true);
    const result = await callApi(
      editingId
        ? `/api/budgets/${encodeURIComponent(editingId)}`
        : "/api/budgets",
      editingId ? "PATCH" : "POST",
      body,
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

  async function handleDelete(budget: Budget) {
    if (deleting) {
      return;
    }
    setDeleteError(null);
    setDeleting(true);
    const result = await callApi(
      `/api/budgets/${encodeURIComponent(budget.id)}`,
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
    if (editingId === budget.id) {
      resetForm();
    }
    router.refresh();
  }

  if (categories.length === 0) {
    return (
      <EmptyState
        description={
          <>
            You need at least one category before creating budgets.{" "}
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

  return (
    <div className="flex flex-col gap-8">
      <section
        aria-labelledby="budget-form-heading"
        className="flex flex-col gap-3"
      >
        <h2 className="text-lg font-semibold" id="budget-form-heading">
          {editingId ? "Edit budget" : "New budget"}
        </h2>
        <form
          className="flex flex-col gap-3"
          key={editingId ?? "new"}
          noValidate
          onSubmit={handleSubmit}
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <SelectField
              error={fieldErrors.category}
              id="budget-category"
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
            <TextField
              error={fieldErrors.period}
              hint="Calendar month (YYYY-MM). Budgets do not carry over."
              id="budget-period"
              label="Month"
              name="period"
              onChange={(event) => setPeriod(event.target.value)}
              type="month"
              value={period}
            />
            <TextField
              error={fieldErrors.amount}
              hint="Exact decimal, up to 2 places. Currency: COP."
              id="budget-amount"
              inputMode="decimal"
              label="Amount"
              name="amount"
              onChange={(event) => setAmount(event.target.value)}
              value={amount}
            />
          </div>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Spent and remaining amounts are derived from active expenses in that
            category and month. Income and transfers do not count.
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
                  : "Add budget"}
            </Button>
            {editingId ? (
              <Button onClick={resetForm} variant="secondary">
                Cancel
              </Button>
            ) : null}
          </div>
        </form>
      </section>

      <section
        aria-labelledby="budget-list-heading"
        className="flex flex-col gap-3"
      >
        <h2 className="text-lg font-semibold" id="budget-list-heading">
          Your budgets
        </h2>
        {budgets.length === 0 ? (
          <EmptyState
            description="Create a monthly budget above to track spending for a category."
            title="No budgets yet"
          />
        ) : (
          <ul className="flex flex-col gap-2">
            {budgets.map((budget) => {
              const confirming = confirmingId === budget.id;
              const categoryName =
                categoryNames.get(budget.category_id) ?? "Unknown category";
              const budgetLabel = `${categoryName} in ${budget.period}`;
              return (
                <li
                  className="rounded border border-zinc-200 p-3 dark:border-zinc-800"
                  key={budget.id}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex flex-col gap-1">
                      <p className="font-medium">
                        {categoryName} · {budget.period}
                      </p>
                      <p className="text-sm text-zinc-600 dark:text-zinc-400">
                        Budget: {budget.amount} {budget.currency}
                      </p>
                      <p className="text-sm text-zinc-600 dark:text-zinc-400">
                        Spent: {budget.spent} {budget.currency}
                      </p>
                      <p className="text-sm text-zinc-600 dark:text-zinc-400">
                        Remaining: {budget.remaining} {budget.currency}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        aria-label={`Edit budget for ${budgetLabel}`}
                        onClick={() => startEdit(budget)}
                        variant="secondary"
                      >
                        Edit
                      </Button>
                      <Button
                        aria-label={`Delete budget for ${budgetLabel}`}
                        onClick={() => {
                          setConfirmingId(budget.id);
                          setDeleteError(null);
                          setEditingId(null);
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
                        Delete the budget for {budgetLabel}? Recorded movements
                        will not be changed.
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          disabled={deleting}
                          onClick={() => handleDelete(budget)}
                        >
                          {deleting ? "Deleting…" : "Yes, delete"}
                        </Button>
                        <Button
                          onClick={() => setConfirmingId(null)}
                          variant="secondary"
                        >
                          Keep budget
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

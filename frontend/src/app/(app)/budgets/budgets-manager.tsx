"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { BudgetProgress } from "@/components/budget-progress";
import { Button } from "@/components/button";
import { SelectField } from "@/components/select-field";
import { EmptyState } from "@/components/states";
import { TextField } from "@/components/text-field";
import { callApi, type ApiResult } from "@/lib/api/browser";
import type { Budget, Category } from "@/lib/api/types";
import { formatMonth } from "@/lib/dates";
import { formatAmount } from "@/lib/format";
import { errorText, type Messages } from "@/lib/i18n";
import { useLocale, useMessages } from "@/lib/i18n/client";

const PERIOD = /^\d{4}-(0[1-9]|1[0-2])$/;
const AMOUNT = /^\d{1,12}(\.\d{1,2})?$/;
const ZERO = /^0+(\.0{1,2})?$/;

type ErrorKey =
  | keyof Messages["common"]["errors"]
  | keyof Messages["budgets"]["errors"];

type FieldErrors = Partial<Record<"category" | "period" | "amount", ErrorKey>>;

// Error code from the Route Handler; the text is chosen when rendering.
function codeFor(result: Extract<ApiResult, { ok: false }>): string {
  return result.code || "fallback";
}

function periodError(value: string): ErrorKey | null {
  const trimmed = value.trim();
  if (!trimmed) {
    return "monthRequired";
  }
  if (!PERIOD.test(trimmed) || trimmed.startsWith("0000")) {
    return "monthFormat";
  }
  return null;
}

function amountError(value: string): ErrorKey | null {
  const trimmed = value.trim();
  if (!trimmed) {
    return "amountRequired";
  }
  if (trimmed.startsWith("-")) {
    return "amountPositive";
  }
  if (!AMOUNT.test(trimmed)) {
    return /^\d{1,12}\.\d{3,}$/.test(trimmed)
      ? "tooManyDecimals"
      : "amountFormat";
  }
  if (ZERO.test(trimmed)) {
    return "amountPositive";
  }
  return null;
}

interface BudgetsManagerProps {
  budgets: Budget[];
  categories: Category[];
  month: string;
}

export function BudgetsManager({
  budgets,
  categories,
  month: shownMonth,
}: BudgetsManagerProps) {
  const router = useRouter();
  const locale = useLocale();
  const { common, budgets: t } = useMessages();
  const errors = { ...common.errors, ...t.errors };
  const firstCategoryId = categories[0]?.id ?? "";
  const categoryNames = new Map(
    categories.map((category) => [category.id, category.name]),
  );

  const [editingId, setEditingId] = useState<string | null>(null);
  const [categoryId, setCategoryId] = useState(firstCategoryId);
  const [period, setPeriod] = useState(shownMonth);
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
    setPeriod(shownMonth);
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
      errors.category = "categoryRequired";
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
      setFormError(codeFor(result));
      return;
    }
    resetForm();
    if (body.period === shownMonth) {
      router.refresh();
    } else {
      // Saved in another month: go there, or the budget would seem lost.
      router.push(`/budgets?month=${body.period}`);
    }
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
      setDeleteError(codeFor(result));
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
            {t.needCategory}{" "}
            <Link
              className="link"
              href="/categories"
            >
              {common.createCategory}
            </Link>
            .
          </>
        }
        title={common.noCategoriesTitle}
      />
    );
  }

  return (
    <div className="flex flex-col gap-14">
      <section
        aria-labelledby="budget-form-heading"
        className="flex flex-col gap-4"
      >
        <h2 className="heading" id="budget-form-heading">
          {editingId ? t.editHeading : t.newHeading}
        </h2>
        <form
          className="flex flex-col gap-4"
          key={editingId ?? "new"}
          noValidate
          onSubmit={handleSubmit}
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <SelectField
              error={fieldErrors.category && errors[fieldErrors.category]}
              id="budget-category"
              label={common.category}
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
              error={fieldErrors.period && errors[fieldErrors.period]}
              hint={t.monthHint}
              id="budget-period"
              label={t.month}
              name="period"
              onChange={(event) => setPeriod(event.target.value)}
              type="month"
              value={period}
            />
            <TextField
              error={fieldErrors.amount && errors[fieldErrors.amount]}
              hint={common.amountHint}
              id="budget-amount"
              inputMode="decimal"
              label={common.amount}
              name="amount"
              onChange={(event) => setAmount(event.target.value)}
              value={amount}
            />
          </div>
          <p className="text-sm text-muted">
            {t.derivedNote}
          </p>
          {formError ? (
            <p className="text-sm font-medium text-danger" role="alert">
              {errorText(errors, formError)}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Button disabled={saving} type="submit">
              {saving
                ? common.saving
                : editingId
                  ? common.saveChanges
                  : t.add}
            </Button>
            {editingId ? (
              <Button onClick={resetForm} variant="secondary">
                {common.cancel}
              </Button>
            ) : null}
          </div>
        </form>
      </section>

      <section
        aria-labelledby="budget-list-heading"
        className="flex flex-col gap-4"
      >
        <h2 className="heading" id="budget-list-heading">
          {t.listHeading}
        </h2>
        {budgets.length === 0 ? (
          <EmptyState
            description={t.emptyDescription}
            title={t.emptyTitle(formatMonth(shownMonth, locale))}
          />
        ) : (
          <ul className="rows">
            {budgets.map((budget) => {
              const confirming = confirmingId === budget.id;
              const categoryName =
                categoryNames.get(budget.category_id) ?? common.unknownCategory;
              const month = formatMonth(budget.period, locale);
              const budgetLabel = t.itemLabel(categoryName, month);
              return (
                <li
                  className="py-4"
                  key={budget.id}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex flex-col gap-1">
                      <p className="font-medium">
                        {categoryName} · {month}
                      </p>
                      <p className="text-sm text-muted tabular-nums">
                        {t.budget}: {formatAmount(budget.amount)} {budget.currency}
                      </p>
                      <p className="text-sm text-muted tabular-nums">
                        {t.spent}: {formatAmount(budget.spent)} {budget.currency}
                      </p>
                      <p className="text-sm text-muted tabular-nums">
                        {t.remaining}: {formatAmount(budget.remaining)} {budget.currency}
                      </p>
                    </div>
                    <div className="-mt-2 -mr-3 ml-auto flex flex-wrap">
                      <Button
                        aria-label={t.editLabel(budgetLabel)}
                        onClick={() => startEdit(budget)}
                        variant="ghost"
                      >
                        {common.edit}
                      </Button>
                      <Button
                        aria-label={t.deleteLabel(budgetLabel)}
                        onClick={() => {
                          setConfirmingId(budget.id);
                          setDeleteError(null);
                        }}
                        variant="ghost"
                      >
                        {common.delete}
                      </Button>
                    </div>
                  </div>

                  <div className="mt-3">
                    <BudgetProgress
                      amount={budget.amount}
                      spent={budget.spent}
                    />
                  </div>

                  {confirming ? (
                    <div className="mt-3 flex flex-col gap-3 bg-panel p-4">
                      <p>{t.confirmDelete(budgetLabel)}</p>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          disabled={deleting}
                          onClick={() => handleDelete(budget)}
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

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
  RecurringMovement,
  RecurringMovementInput,
  RecurringMovementType,
} from "@/lib/api/types";

const MAX_DESCRIPTION_LENGTH = 255;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const AMOUNT = /^\d{1,12}(\.\d{1,2})?$/;
const ZERO = /^0+(\.0{1,2})?$/;

const ERROR_MESSAGES: Record<string, string> = {
  invalid_recurring:
    "The server rejected the recurring movement. Check the category, account, amount, and dates.",
  network: "Could not reach the server. Check your connection and try again.",
  forbidden: "You do not have permission to change recurring movements (403).",
  forbidden_origin:
    "This request was blocked for security reasons. Reload the page and try again.",
  not_found: "That recurring movement no longer exists. Reload the page.",
  upstream_timeout: "The server took too long to respond. Try again.",
  upstream_unavailable: "The server is unavailable. Try again shortly.",
};

type FormErrors = Partial<
  Record<
    | "type"
    | "category"
    | "account"
    | "amount"
    | "startDate"
    | "endDate"
    | "description",
    string
  >
>;

function messageFor(result: Extract<ApiResult, { ok: false }>): string {
  return (
    ERROR_MESSAGES[result.code] ??
    "Could not save the recurring movement. Try again."
  );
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
  type: RecurringMovementType,
  categoryId: string,
  accountId: string,
  amount: string,
  startDate: string,
  endDate: string,
  description: string,
): FormErrors {
  const errors: FormErrors = {};
  if (type !== "income" && type !== "expense") {
    errors.type = "Choose income or expense.";
  }
  if (!categoryId) {
    errors.category = "Choose a category.";
  }
  if (!accountId) {
    errors.account = "Choose an account.";
  }
  const amountMessage = amountError(amount);
  if (amountMessage) {
    errors.amount = amountMessage;
  }
  const trimmedStart = startDate.trim();
  if (!trimmedStart) {
    errors.startDate = "Choose a start date.";
  } else if (!DATE.test(trimmedStart)) {
    errors.startDate = "Use a date in YYYY-MM-DD format.";
  }
  const trimmedEnd = endDate.trim();
  if (trimmedEnd) {
    if (!DATE.test(trimmedEnd)) {
      errors.endDate = "Use a date in YYYY-MM-DD format.";
    } else if (
      DATE.test(trimmedStart) &&
      trimmedEnd < trimmedStart
    ) {
      errors.endDate = "End date must be on or after the start date.";
    }
  }
  if (description.trim().length > MAX_DESCRIPTION_LENGTH) {
    errors.description = `Use at most ${MAX_DESCRIPTION_LENGTH} characters.`;
  }
  return errors;
}

interface RecurringMovementsManagerProps {
  accounts: Account[];
  categories: Category[];
  defaultDate: string;
  recurringMovements: RecurringMovement[];
}

export function RecurringMovementsManager({
  accounts,
  categories,
  defaultDate,
  recurringMovements,
}: RecurringMovementsManagerProps) {
  const router = useRouter();
  const firstCategoryId = categories[0]?.id ?? "";
  const firstAccountId = accounts[0]?.id ?? "";
  const categoryNames = new Map(
    categories.map((category) => [category.id, category.name]),
  );
  const accountNames = new Map(
    accounts.map((account) => [account.id, account.name]),
  );

  const [editingId, setEditingId] = useState<string | null>(null);
  const [type, setType] = useState<RecurringMovementType>("income");
  const [categoryId, setCategoryId] = useState(firstCategoryId);
  const [accountId, setAccountId] = useState(firstAccountId);
  const [amount, setAmount] = useState("");
  const [startDate, setStartDate] = useState(defaultDate);
  const [endDate, setEndDate] = useState("");
  const [description, setDescription] = useState("");
  const [fieldErrors, setFieldErrors] = useState<FormErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [generating, setGenerating] = useState(false);
  const [generateError, setGenerateError] = useState<string | null>(null);
  const [generateMessage, setGenerateMessage] = useState<string | null>(null);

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
    setAmount("");
    setStartDate(defaultDate);
    setEndDate("");
    setDescription("");
    setFieldErrors({});
    setFormError(null);
  }

  function startEdit(template: RecurringMovement) {
    setEditingId(template.id);
    setType(template.type);
    setCategoryId(
      categoryNames.has(template.category_id)
        ? template.category_id
        : firstCategoryId,
    );
    setAccountId(
      accountNames.has(template.account_id)
        ? template.account_id
        : firstAccountId,
    );
    setAmount(template.amount);
    setStartDate(template.start_date);
    setEndDate(template.end_date ?? "");
    setDescription(template.description ?? "");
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
    const errors = validateForm(
      type,
      categoryId,
      accountId,
      amount,
      startDate,
      endDate,
      description,
    );
    setFieldErrors(errors);
    setFormError(null);
    if (Object.keys(errors).length > 0) {
      return;
    }

    const mutable = {
      category_id: categoryId,
      account_id: accountId,
      amount: amount.trim(),
      description: description.trim() || null,
      end_date: endDate.trim() || null,
    };
    const input: RecurringMovementInput = {
      type,
      ...mutable,
      start_date: startDate.trim(),
    };

    setSaving(true);
    const result = await callApi(
      editingId
        ? `/api/recurring-movements/${encodeURIComponent(editingId)}`
        : "/api/recurring-movements",
      editingId ? "PATCH" : "POST",
      editingId ? mutable : input,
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

  async function handleDeactivate(id: string) {
    if (deleting) {
      return;
    }
    setDeleteError(null);
    setDeleting(true);
    const result = await callApi(
      `/api/recurring-movements/${encodeURIComponent(id)}`,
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

  async function handleGenerate() {
    if (generating) {
      return;
    }
    setGenerating(true);
    setGenerateError(null);
    setGenerateMessage(null);
    const result = await callApi("/api/recurring-movements/generate", "POST");
    setGenerating(false);
    if (handleExpired(result)) {
      return;
    }
    if (!result.ok) {
      setGenerateError(messageFor(result));
      return;
    }
    const data = result.data as
      | { generation?: { generated_count?: unknown } }
      | undefined;
    const count =
      typeof data?.generation?.generated_count === "number"
        ? data.generation.generated_count
        : null;
    setGenerateMessage(
      count === null
        ? "Generation completed."
        : count === 0
          ? "No movements were due."
          : `Generated ${count} ${count === 1 ? "movement" : "movements"}.`,
    );
    router.refresh();
  }

  if (categories.length === 0) {
    return (
      <EmptyState
        description={
          <>
            You need at least one category before creating recurring movements.{" "}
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
            You need at least one account before creating recurring movements.{" "}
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

  return (
    <div className="flex flex-col gap-8">
      <section
        aria-labelledby="generate-recurring-heading"
        className="flex flex-col gap-3"
      >
        <h2 className="text-lg font-semibold" id="generate-recurring-heading">
          Generate due movements
        </h2>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Creates every missing monthly occurrence up to today for your active
          templates. Already generated movements are not duplicated.
        </p>
        <div>
          <Button disabled={generating} onClick={handleGenerate}>
            {generating ? "Generating…" : "Generate due movements"}
          </Button>
        </div>
        {generateError ? (
          <p className="text-sm text-red-600 dark:text-red-400" role="alert">
            {generateError}
          </p>
        ) : null}
        {generateMessage ? <p role="status">{generateMessage}</p> : null}
      </section>

      <section
        aria-labelledby="recurring-form-heading"
        className="flex flex-col gap-3"
      >
        <h2 className="text-lg font-semibold" id="recurring-form-heading">
          {editingId ? "Edit recurring movement" : "New recurring movement"}
        </h2>
        <form
          className="flex flex-col gap-3"
          key={editingId ?? "new"}
          noValidate
          onSubmit={handleSubmit}
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <SelectField
              disabled={editingId !== null}
              error={fieldErrors.type}
              hint={
                editingId
                  ? "Template type cannot be changed. Deactivate it and create a new one to change it."
                  : undefined
              }
              id="recurring-type"
              label="Type"
              name="type"
              onChange={(event) =>
                setType(event.target.value as RecurringMovementType)
              }
              value={type}
            >
              <option value="income">Income</option>
              <option value="expense">Expense</option>
            </SelectField>
            <SelectField
              autoFocus={editingId !== null}
              error={fieldErrors.category}
              id="recurring-category"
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
            <SelectField
              error={fieldErrors.account}
              id="recurring-account"
              label="Account"
              name="account_id"
              onChange={(event) => setAccountId(event.target.value)}
              value={accountId}
            >
              {accounts.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.name}
                  {account.is_default ? " (default)" : ""}
                </option>
              ))}
            </SelectField>
            <TextField
              error={fieldErrors.amount}
              hint="Exact decimal, up to 2 places. Currency: COP."
              id="recurring-amount"
              inputMode="decimal"
              label="Amount"
              name="amount"
              onChange={(event) => setAmount(event.target.value)}
              value={amount}
            />
            <TextField
              disabled={editingId !== null}
              error={fieldErrors.startDate}
              hint={
                editingId
                  ? "Start date cannot be changed; it anchors the monthly schedule."
                  : "First monthly occurrence (YYYY-MM-DD); occurrences are clamped to month end."
              }
              id="recurring-start-date"
              label="Start date"
              name="start_date"
              onChange={(event) => setStartDate(event.target.value)}
              type="date"
              value={startDate}
            />
            <TextField
              error={fieldErrors.endDate}
              hint="Optional. No occurrences are generated after this date."
              id="recurring-end-date"
              label="End date (optional)"
              name="end_date"
              onChange={(event) => setEndDate(event.target.value)}
              type="date"
              value={endDate}
            />
          </div>
          <TextField
            error={fieldErrors.description}
            id="recurring-description"
            label="Description (optional)"
            maxLength={MAX_DESCRIPTION_LENGTH}
            name="description"
            onChange={(event) => setDescription(event.target.value)}
            value={description}
          />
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
                  : "Add recurring movement"}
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
        aria-labelledby="recurring-list-heading"
        className="flex flex-col gap-3"
      >
        <h2 className="text-lg font-semibold" id="recurring-list-heading">
          Your recurring movements
        </h2>
        {recurringMovements.length === 0 ? (
          <EmptyState
            description="Create a monthly template above, then use Generate due movements to record occurrences up to today."
            title="No recurring movements yet"
          />
        ) : (
          <ul className="flex flex-col gap-2">
            {recurringMovements.map((template) => {
              const confirming = confirmingId === template.id;
              const categoryName =
                categoryNames.get(template.category_id) ?? "Unknown category";
              const accountName =
                accountNames.get(template.account_id) ?? "Unknown account";
              const typeLabel = template.type === "income" ? "Income" : "Expense";
              const templateLabel = `${typeLabel} for ${categoryName} starting ${template.start_date}`;
              return (
                <li
                  className="rounded border border-zinc-200 p-3 dark:border-zinc-800"
                  key={template.id}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex flex-col gap-1">
                      <p className="font-medium">
                        {typeLabel} · {categoryName}
                      </p>
                      <p className="text-sm text-zinc-600 dark:text-zinc-400">
                        {accountName} · {template.amount} COP
                      </p>
                      <p className="text-sm text-zinc-600 dark:text-zinc-400">
                        Monthly · Starts {template.start_date}
                        {template.end_date
                          ? ` · Ends ${template.end_date}`
                          : " · No end date"}
                      </p>
                      {template.description ? (
                        <p className="text-sm text-zinc-600 dark:text-zinc-400">
                          {template.description}
                        </p>
                      ) : null}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        aria-label={`Edit ${templateLabel}`}
                        onClick={() => startEdit(template)}
                        variant="secondary"
                      >
                        Edit
                      </Button>
                      <Button
                        aria-label={`Deactivate ${templateLabel}`}
                        onClick={() => {
                          setConfirmingId(template.id);
                          setDeleteError(null);
                          setEditingId(null);
                        }}
                        variant="secondary"
                      >
                        Deactivate
                      </Button>
                    </div>
                  </div>

                  {confirming ? (
                    <div className="mt-3 flex flex-col gap-2 border-t border-zinc-200 pt-3 dark:border-zinc-800">
                      <p>
                        Deactivate this recurring template? It stops generating
                        future movements. Already generated movements are kept.
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          disabled={deleting}
                          onClick={() => handleDeactivate(template.id)}
                        >
                          {deleting ? "Deactivating…" : "Yes, deactivate"}
                        </Button>
                        <Button
                          onClick={() => setConfirmingId(null)}
                          variant="secondary"
                        >
                          Keep template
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

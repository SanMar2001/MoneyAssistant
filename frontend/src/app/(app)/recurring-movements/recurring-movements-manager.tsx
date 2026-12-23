"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/button";
import { MovementIcon } from "@/components/money";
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
import { formatDate } from "@/lib/dates";
import { formatAmount } from "@/lib/format";
import { errorText, type Messages } from "@/lib/i18n";
import { useLocale, useMessages } from "@/lib/i18n/client";

const MAX_DESCRIPTION_LENGTH = 255;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const AMOUNT = /^\d{1,12}(\.\d{1,2})?$/;
const ZERO = /^0+(\.0{1,2})?$/;

type ErrorKey =
  | keyof Messages["common"]["errors"]
  | keyof Messages["recurring"]["errors"];

type FormErrors = Partial<
  Record<
    | "type"
    | "category"
    | "account"
    | "amount"
    | "startDate"
    | "endDate"
    | "description",
    ErrorKey
  >
>;

// Error code from the Route Handler; the text is chosen when rendering.
function codeFor(result: Extract<ApiResult, { ok: false }>): string {
  return result.code || "fallback";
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
    errors.type = "typeRequired";
  }
  if (!categoryId) {
    errors.category = "categoryRequired";
  }
  if (!accountId) {
    errors.account = "accountRequired";
  }
  const amountMessage = amountError(amount);
  if (amountMessage) {
    errors.amount = amountMessage;
  }
  const trimmedStart = startDate.trim();
  if (!trimmedStart) {
    errors.startDate = "startDateRequired";
  } else if (!DATE.test(trimmedStart)) {
    errors.startDate = "dateFormat";
  }
  const trimmedEnd = endDate.trim();
  if (trimmedEnd) {
    if (!DATE.test(trimmedEnd)) {
      errors.endDate = "dateFormat";
    } else if (
      DATE.test(trimmedStart) &&
      trimmedEnd < trimmedStart
    ) {
      errors.endDate = "endBeforeStart";
    }
  }
  if (description.trim().length > MAX_DESCRIPTION_LENGTH) {
    errors.description = "descriptionTooLong";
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
  const locale = useLocale();
  const { common, recurring: t } = useMessages();
  const errors = { ...common.errors, ...t.errors };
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
  // `count` is null when the backend omits it; the whole state is null before generating.
  const [generated, setGenerated] = useState<{ count: number | null } | null>(
    null,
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
      setFormError(codeFor(result));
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
      setDeleteError(codeFor(result));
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
    setGenerated(null);
    const result = await callApi("/api/recurring-movements/generate", "POST");
    setGenerating(false);
    if (handleExpired(result)) {
      return;
    }
    if (!result.ok) {
      setGenerateError(codeFor(result));
      return;
    }
    const data = result.data as
      | { generation?: { generated_count?: unknown } }
      | undefined;
    const count =
      typeof data?.generation?.generated_count === "number"
        ? data.generation.generated_count
        : null;
    setGenerated({ count });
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

  if (accounts.length === 0) {
    return (
      <EmptyState
        description={
          <>
            {t.needAccount}{" "}
            <Link
              className="link"
              href="/accounts"
            >
              {common.manageAccounts}
            </Link>
            .
          </>
        }
        title={common.noAccountsTitle}
      />
    );
  }

  return (
    <div className="flex flex-col gap-14">
      <section
        aria-labelledby="generate-recurring-heading"
        className="flex flex-col gap-4"
      >
        <h2 className="heading" id="generate-recurring-heading">
          {t.generate}
        </h2>
        <p className="text-sm text-muted">
          {t.generateNote}
        </p>
        <div>
          <Button disabled={generating} onClick={handleGenerate}>
            {generating ? t.generating : t.generate}
          </Button>
        </div>
        {generateError ? (
          <p className="text-sm font-medium text-danger" role="alert">
            {errorText(errors, generateError)}
          </p>
        ) : null}
        {generated ? <p role="status">{t.generated(generated.count)}</p> : null}
      </section>

      <section
        aria-labelledby="recurring-form-heading"
        className="flex flex-col gap-4"
      >
        <h2 className="heading" id="recurring-form-heading">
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
              disabled={editingId !== null}
              error={fieldErrors.type && errors[fieldErrors.type]}
              hint={
                editingId
                  ? t.typeLocked
                  : undefined
              }
              id="recurring-type"
              label={common.type}
              name="type"
              onChange={(event) =>
                setType(event.target.value as RecurringMovementType)
              }
              value={type}
            >
              <option value="income">{common.types.income}</option>
              <option value="expense">{common.types.expense}</option>
            </SelectField>
            <SelectField
              autoFocus={editingId !== null}
              error={fieldErrors.category && errors[fieldErrors.category]}
              id="recurring-category"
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
            <SelectField
              error={fieldErrors.account && errors[fieldErrors.account]}
              id="recurring-account"
              label={common.account}
              name="account_id"
              onChange={(event) => setAccountId(event.target.value)}
              value={accountId}
            >
              {accounts.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.name}
                  {account.is_default ? common.defaultSuffix : ""}
                </option>
              ))}
            </SelectField>
            <TextField
              error={fieldErrors.amount && errors[fieldErrors.amount]}
              hint={common.amountHint}
              id="recurring-amount"
              inputMode="decimal"
              label={common.amount}
              name="amount"
              onChange={(event) => setAmount(event.target.value)}
              value={amount}
            />
            <TextField
              disabled={editingId !== null}
              error={fieldErrors.startDate && errors[fieldErrors.startDate]}
              hint={
                editingId
                  ? t.startDateLocked
                  : t.startDateHint
              }
              id="recurring-start-date"
              label={t.startDate}
              name="start_date"
              onChange={(event) => setStartDate(event.target.value)}
              type="date"
              value={startDate}
            />
            <TextField
              error={fieldErrors.endDate && errors[fieldErrors.endDate]}
              hint={t.endDateHint}
              id="recurring-end-date"
              label={t.endDate}
              name="end_date"
              onChange={(event) => setEndDate(event.target.value)}
              type="date"
              value={endDate}
            />
          </div>
          <TextField
            error={fieldErrors.description && errors[fieldErrors.description]}
            id="recurring-description"
            label={common.descriptionOptional}
            maxLength={MAX_DESCRIPTION_LENGTH}
            name="description"
            onChange={(event) => setDescription(event.target.value)}
            value={description}
          />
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
        aria-labelledby="recurring-list-heading"
        className="flex flex-col gap-4"
      >
        <h2 className="heading" id="recurring-list-heading">
          {t.listHeading}
        </h2>
        {recurringMovements.length === 0 ? (
          <EmptyState
            description={t.emptyDescription}
            title={t.emptyTitle}
          />
        ) : (
          <ul className="rows">
            {recurringMovements.map((template) => {
              const confirming = confirmingId === template.id;
              const categoryName =
                categoryNames.get(template.category_id) ?? common.unknownCategory;
              const accountName =
                accountNames.get(template.account_id) ?? common.unknownAccount;
              const typeLabel = common.types[template.type];
              const templateLabel = t.itemLabel(
                typeLabel,
                categoryName,
                formatDate(template.start_date, locale),
              );
              return (
                <li
                  className="py-4"
                  key={template.id}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex min-w-0 items-start gap-3">
                      <MovementIcon type={template.type} />
                      <div className="flex min-w-0 flex-col gap-1">
                        <p className="font-medium">
                          {typeLabel} · {categoryName}
                        </p>
                        <p className="text-sm text-muted tabular-nums">
                          {accountName} · {formatAmount(template.amount)} COP
                        </p>
                        <p className="text-sm text-muted">
                          {t.schedule(
                            formatDate(template.start_date, locale),
                            template.end_date &&
                              formatDate(template.end_date, locale),
                          )}
                        </p>
                        {template.description ? (
                          <p className="text-sm text-muted">
                            {template.description}
                          </p>
                        ) : null}
                      </div>
                    </div>
                    <div className="-mt-2 -mr-3 ml-auto flex flex-wrap">
                      <Button
                        aria-label={common.editItem(templateLabel)}
                        onClick={() => startEdit(template)}
                        variant="ghost"
                      >
                        {common.edit}
                      </Button>
                      <Button
                        aria-label={t.deactivateLabel(templateLabel)}
                        onClick={() => {
                          setConfirmingId(template.id);
                          setDeleteError(null);
                          setEditingId(null);
                        }}
                        variant="ghost"
                      >
                        {t.deactivate}
                      </Button>
                    </div>
                  </div>

                  {confirming ? (
                    <div className="mt-3 flex flex-col gap-3 bg-panel p-4">
                      <p>
                        {t.confirmDeactivate}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          disabled={deleting}
                          onClick={() => handleDeactivate(template.id)}
                          variant="danger"
                        >
                          {deleting ? t.deactivating : t.confirmDeactivateButton}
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

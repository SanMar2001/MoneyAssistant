"use client";

import Form from "next/form";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/button";
import { Money, MovementIcon } from "@/components/money";
import { MonthNav } from "@/components/month-nav";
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
import { formatDate, formatMonth } from "@/lib/dates";
import { formatAmount } from "@/lib/format";
import { errorText, type Messages } from "@/lib/i18n";
import { useLocale, useMessages } from "@/lib/i18n/client";

const MAX_DESCRIPTION_LENGTH = 255;
const AMOUNT = /^\d{1,12}(\.\d{1,2})?$/;
const ZERO = /^0+(\.0{1,2})?$/;

type ErrorKey =
  | keyof Messages["common"]["errors"]
  | keyof Messages["movements"]["errors"];

type FormErrors = Partial<
  Record<
    | "type"
    | "category"
    | "account"
    | "transferAccount"
    | "amount"
    | "date"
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
    errors.type = "typeRequired";
  }
  if (type === "transfer") {
    if (!accountId) {
      errors.account = "sourceRequired";
    }
    if (!transferAccountId) {
      errors.transferAccount = "destinationRequired";
    } else if (transferAccountId === accountId) {
      errors.transferAccount = "sameAccount";
    }
  } else {
    if (!categoryId) {
      errors.category = "categoryRequired";
    }
    if (!accountId) {
      errors.account = "accountRequired";
    }
  }
  const amountMessage = amountError(amount);
  if (amountMessage) {
    errors.amount = amountMessage;
  }
  if (!date) {
    errors.date = "dateRequired";
  } else if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    errors.date = "dateFormat";
  }
  if (description.trim().length > MAX_DESCRIPTION_LENGTH) {
    errors.description = "descriptionTooLong";
  }
  return errors;
}

interface MovementsManagerProps {
  categories: Category[];
  accounts: Account[];
  defaultDate: string;
  filters: {
    month: string;
    type: string;
    categoryId: string;
    accountId: string;
    from: string;
    to: string;
  };
  movements: Movement[];
}

export function MovementsManager({
  categories,
  accounts,
  defaultDate,
  filters,
  movements,
}: MovementsManagerProps) {
  const router = useRouter();
  const locale = useLocale();
  const { common, home, movements: t } = useMessages();
  const errors = { ...common.errors, ...t.errors };
  const firstCategoryId = categories[0]?.id ?? "";
  const firstAccountId = accounts[0]?.id ?? "";
  const firstTransferAccountId =
    accounts.find((account) => account.id !== firstAccountId)?.id ?? "";

  const [editingId, setEditingId] = useState<string | null>(null);
  const [type, setType] = useState<MovementType>("expense");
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
    setType("expense");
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
      setFormError(codeFor(result));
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
      setDeleteError(codeFor(result));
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

  const ranged = Boolean(filters.from || filters.to);
  const filtersActive = Boolean(
    ranged || filters.type || filters.categoryId || filters.accountId,
  );
  const monthHref = (month: string) => {
    const query = new URLSearchParams({ month });
    if (filters.type) query.set("type", filters.type);
    if (filters.categoryId) query.set("category_id", filters.categoryId);
    if (filters.accountId) query.set("account_id", filters.accountId);
    return `/movements?${query}`;
  };

  const isTransfer = type === "transfer";
  const editingTransfer = editingId !== null && type === "transfer";

  return (
    <div className="flex flex-col gap-14">
      <section
        aria-labelledby="movement-form-heading"
        className="flex flex-col gap-4"
      >
        <h2 className="heading" id="movement-form-heading">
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
              autoFocus={editingId !== null}
              disabled={editingTransfer}
              error={fieldErrors.type && errors[fieldErrors.type]}
              hint={
                editingTransfer
                  ? t.transferTypeLocked
                  : undefined
              }
              id="movement-type"
              label={common.type}
              name="type"
              onChange={(event) =>
                handleTypeChange(event.target.value as MovementType)
              }
              value={type}
            >
              {editingTransfer ? (
                <option value="transfer">{common.types.transfer}</option>
              ) : editingId ? (
                <>
                  <option value="income">{common.types.income}</option>
                  <option value="expense">{common.types.expense}</option>
                </>
              ) : (
                <>
                  <option value="income">{common.types.income}</option>
                  <option value="expense">{common.types.expense}</option>
                  <option value="transfer">{common.types.transfer}</option>
                </>
              )}
            </SelectField>
            <SelectField
              error={fieldErrors.account && errors[fieldErrors.account]}
              id="movement-account"
              label={isTransfer ? t.fromAccount : common.account}
              name="account_id"
              onChange={(event) => setAccountId(event.target.value)}
              value={accountId}
            >
              {accounts.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.name}{account.is_default ? common.defaultSuffix : ""}
                </option>
              ))}
            </SelectField>
            {isTransfer ? (
              <SelectField
                error={fieldErrors.transferAccount && errors[fieldErrors.transferAccount]}
                id="movement-transfer-account"
                label={t.toAccount}
                name="transfer_account_id"
                onChange={(event) =>
                  setTransferAccountId(event.target.value)
                }
                value={transferAccountId}
              >
                <option value="">{t.chooseAccount}</option>
                {accounts.map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.name}
                    {account.is_default ? common.defaultSuffix : ""}
                  </option>
                ))}
              </SelectField>
            ) : (
              <SelectField
                error={fieldErrors.category && errors[fieldErrors.category]}
                id="movement-category"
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
            )}
            <TextField
              error={fieldErrors.amount && errors[fieldErrors.amount]}
              hint={common.amountHint}
              id="movement-amount"
              inputMode="decimal"
              label={common.amount}
              name="amount"
              onChange={(event) => setAmount(event.target.value)}
              value={amount}
            />
            <TextField
              error={fieldErrors.date && errors[fieldErrors.date]}
              id="movement-date"
              label={t.date}
              name="occurred_at"
              onChange={(event) => setDate(event.target.value)}
              type="date"
              value={date}
            />
          </div>
          <TextField
            error={fieldErrors.description && errors[fieldErrors.description]}
            id="movement-description"
            label={common.descriptionOptional}
            maxLength={MAX_DESCRIPTION_LENGTH}
            name="description"
            onChange={(event) => setDescription(event.target.value)}
            value={description}
          />
          <p className="text-sm text-muted">
            {t.accountsNote}{" "}
            <Link
              className="link"
              href="/accounts"
            >
              {common.manageAccounts}
            </Link>
            .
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
        aria-labelledby="movement-list-heading"
        className="flex flex-col gap-4"
      >
        <h2 className="heading" id="movement-list-heading">
          {t.listHeading}
        </h2>
        {ranged ? null : (
          <MonthNav
            href={monthHref}
            labels={home}
            locale={locale}
            month={filters.month}
          />
        )}
        <details open={filtersActive}>
          <summary className="cursor-pointer py-2.5 font-medium">
            {t.filters}
          </summary>
          {/* The URL holds the filters; the key resets the fields when it changes. */}
          <Form
            action="/movements"
            className="grid grid-cols-1 gap-3 pt-2 sm:grid-cols-3"
            key={`${monthHref(filters.month)} ${filters.from} ${filters.to}`}
          >
            <input name="month" type="hidden" value={filters.month} />
            <TextField
              defaultValue={filters.from}
              hint={t.rangeHint}
              id="filter-from"
              label={t.fromDate}
              name="date_from"
              type="date"
            />
            <TextField
              defaultValue={filters.to}
              id="filter-to"
              label={t.toDate}
              name="date_to"
              type="date"
            />
            <SelectField
              defaultValue={filters.type}
              id="filter-type"
              label={t.filterType}
              name="type"
            >
              <option value="">{t.allTypes}</option>
              <option value="income">{common.types.income}</option>
              <option value="expense">{common.types.expense}</option>
              <option value="transfer">{common.types.transfer}</option>
            </SelectField>
            <SelectField
              defaultValue={filters.categoryId}
              id="filter-category"
              label={t.filterCategory}
              name="category_id"
            >
              <option value="">{t.allCategories}</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </SelectField>
            <SelectField
              defaultValue={filters.accountId}
              id="filter-account"
              label={t.filterAccount}
              name="account_id"
            >
              <option value="">{t.allAccounts}</option>
              {accounts.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.name}
                </option>
              ))}
            </SelectField>
            <div className="flex flex-wrap items-center gap-3 sm:col-span-3">
              <Button type="submit" variant="secondary">
                {t.applyFilters}
              </Button>
              {filtersActive ? (
                <Link className="link" href={`/movements?month=${filters.month}`}>
                  {t.clearFilters}
                </Link>
              ) : null}
            </div>
          </Form>
        </details>
        {movements.length === 0 ? (
          filtersActive ? (
            <EmptyState
              description={t.noMatchDescription}
              title={t.noMatchTitle}
            />
          ) : (
            <EmptyState
              description={t.emptyDescription}
              title={t.emptyTitle(formatMonth(filters.month, locale))}
            />
          )
        ) : (
          <ul className="rows">
            {movements.map((movement) => {
              const isMovementTransfer = movement.type === "transfer";
              const typeLabel = common.types[movement.type];
              const amountLabel = formatAmount(movement.amount);
              const dateLabel = formatDate(movement.occurred_at, locale);
              const sourceName =
                accountNames.get(movement.account_id) ?? common.unknownAccount;
              const destinationName = movement.transfer_account_id
                ? accountNames.get(movement.transfer_account_id) ??
                  common.unknownAccount
                : common.unknownAccount;
              const categoryName = movement.category_id
                ? categoryNames.get(movement.category_id) ?? common.unknownCategory
                : common.unknownCategory;
              const rowLabel = isMovementTransfer
                ? t.transferLabel(sourceName, destinationName, amountLabel, dateLabel)
                : t.movementLabel(categoryName, amountLabel, dateLabel);
              const heading = isMovementTransfer
                ? `${typeLabel} · ${sourceName} → ${destinationName}`
                : `${typeLabel} · ${categoryName}`;
              const confirming = confirmingId === movement.id;
              return (
                <li
                  className="py-4"
                  key={movement.id}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex min-w-0 items-start gap-3">
                      <MovementIcon type={movement.type} />
                      <div className="flex min-w-0 flex-col gap-1">
                        <p className="font-medium">{heading}</p>
                        <p className="text-sm text-muted">
                          {isMovementTransfer
                            ? dateLabel
                            : `${sourceName} · ${dateLabel}`}
                          {movement.description
                            ? ` · ${movement.description}`
                            : ""}
                          {movement.recurring_movement_id
                            ? ` · ${t.recurringMark}`
                            : ""}
                        </p>
                      </div>
                    </div>
                    <div className="-mt-2 -mr-3 ml-auto flex flex-wrap items-center justify-end">
                      <Money type={movement.type}>
                        {amountLabel} {movement.currency}
                      </Money>
                      <Button
                        aria-label={common.editItem(rowLabel)}
                        onClick={() => startEdit(movement)}
                        variant="ghost"
                      >
                        {common.edit}
                      </Button>
                      <Button
                        aria-label={common.deleteItem(rowLabel)}
                        onClick={() => {
                          setConfirmingId(movement.id);
                          setDeleteError(null);
                        }}
                        variant="ghost"
                      >
                        {common.delete}
                      </Button>
                    </div>
                  </div>

                  {confirming ? (
                    <div className="mt-3 flex flex-col gap-3 bg-panel p-4">
                      <p>
                        {isMovementTransfer
                          ? t.confirmDeleteTransfer(
                              `${amountLabel} ${movement.currency}`,
                              sourceName,
                              destinationName,
                            )
                          : t.confirmDeleteMovement(
                              `${amountLabel} ${movement.currency}`,
                              categoryName,
                            )}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          disabled={deleting}
                          onClick={() => handleDelete(movement.id)}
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

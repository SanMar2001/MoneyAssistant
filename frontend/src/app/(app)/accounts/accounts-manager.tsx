"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/button";
import { SelectField } from "@/components/select-field";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { TextField } from "@/components/text-field";
import { callApi, type ApiResult } from "@/lib/api/browser";
import type { Account, AccountBalanceHistory } from "@/lib/api/types";
import { formatDate, formatMonthTitle } from "@/lib/dates";
import { formatAmount } from "@/lib/format";
import { errorText, type Messages } from "@/lib/i18n";
import { useLocale, useMessages } from "@/lib/i18n/client";

const MAX_NAME_LENGTH = 100;
const OPENING_BALANCE = /^-?\d{1,12}(\.\d{1,2})?$/;
const TOO_MANY_DECIMALS = /^-?\d{1,12}\.\d{3,}$/;

type ErrorKey =
  | keyof Messages["common"]["errors"]
  | keyof Messages["accounts"]["errors"];

type FieldErrors = Partial<Record<"name" | "openingBalance", ErrorKey>>;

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

function openingBalanceError(value: string, optional: boolean): ErrorKey | null {
  const trimmed = value.trim();
  if (!trimmed) {
    return optional ? null : "openingBalanceRequired";
  }
  if (TOO_MANY_DECIMALS.test(trimmed)) {
    return "tooManyDecimals";
  }
  if (!OPENING_BALANCE.test(trimmed)) {
    return "openingBalanceFormat";
  }
  return null;
}

interface AccountsManagerProps {
  accounts: Account[];
  selectedAccountId: string;
  history: AccountBalanceHistory | null;
  historyError: string | null;
}

export function AccountsManager({
  accounts,
  selectedAccountId,
  history,
  historyError,
}: AccountsManagerProps) {
  const router = useRouter();
  const locale = useLocale();
  const { common, accounts: t } = useMessages();
  const errors = { ...common.errors, ...t.errors };

  const [newName, setNewName] = useState("");
  const [newOpeningBalance, setNewOpeningBalance] = useState("");
  const [newFieldErrors, setNewFieldErrors] = useState<FieldErrors>({});
  const [newFormError, setNewFormError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editOpeningBalance, setEditOpeningBalance] = useState("");
  const [editFieldErrors, setEditFieldErrors] = useState<FieldErrors>({});
  const [editFormError, setEditFormError] = useState<string | null>(null);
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
    const errors: FieldErrors = {};
    const nameMessage = nameError(newName);
    if (nameMessage) {
      errors.name = nameMessage;
    }
    const openingMessage = openingBalanceError(newOpeningBalance, true);
    if (openingMessage) {
      errors.openingBalance = openingMessage;
    }
    setNewFieldErrors(errors);
    setNewFormError(null);
    if (Object.keys(errors).length > 0) {
      return;
    }

    const body: { name: string; opening_balance?: string } = {
      name: newName.trim(),
    };
    if (newOpeningBalance.trim()) {
      body.opening_balance = newOpeningBalance.trim();
    }

    setCreating(true);
    const result = await callApi("/api/accounts", "POST", body);
    setCreating(false);
    if (handleExpired(result)) {
      return;
    }
    if (!result.ok) {
      setNewFormError(codeFor(result));
      return;
    }
    setNewName("");
    setNewOpeningBalance("");
    setNewFieldErrors({});
    router.refresh();
  }

  function startEdit(account: Account) {
    setEditingId(account.id);
    setEditName(account.name);
    setEditOpeningBalance(account.opening_balance);
    setEditFieldErrors({});
    setEditFormError(null);
    setConfirmingId(null);
    setDeleteError(null);
  }

  async function handleUpdate(
    event: React.FormEvent<HTMLFormElement>,
    account: Account,
  ) {
    event.preventDefault();
    if (savingEdit) {
      return;
    }
    const errors: FieldErrors = {};
    const nameMessage = nameError(editName);
    if (nameMessage) {
      errors.name = nameMessage;
    }
    const openingMessage = openingBalanceError(editOpeningBalance, false);
    if (openingMessage) {
      errors.openingBalance = openingMessage;
    }
    setEditFieldErrors(errors);
    setEditFormError(null);
    if (Object.keys(errors).length > 0) {
      return;
    }

    setSavingEdit(true);
    const result = await callApi(
      `/api/accounts/${encodeURIComponent(account.id)}`,
      "PATCH",
      {
        name: editName.trim(),
        opening_balance: editOpeningBalance.trim(),
      },
    );
    setSavingEdit(false);
    if (handleExpired(result)) {
      return;
    }
    if (!result.ok) {
      setEditFormError(codeFor(result));
      return;
    }
    setEditingId(null);
    router.refresh();
  }

  async function handleDelete(account: Account) {
    if (deleting) {
      return;
    }
    setDeleteError(null);
    setDeleting(true);
    const result = await callApi(
      `/api/accounts/${encodeURIComponent(account.id)}`,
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

  function selectHistoryAccount(id: string) {
    router.push(`/accounts?account=${encodeURIComponent(id)}`);
  }

  return (
    <div className="flex flex-col gap-14">
      <section
        aria-labelledby="new-account-heading"
        className="flex flex-col gap-4"
      >
        <h2 className="heading" id="new-account-heading">
          {t.newHeading}
        </h2>
        <form className="flex flex-col gap-4" noValidate onSubmit={handleCreate}>
          <TextField
            autoFocus
            error={newFieldErrors.name && errors[newFieldErrors.name]}
            hint={common.nameHint}
            id="new-account-name"
            label={t.name}
            maxLength={MAX_NAME_LENGTH}
            name="name"
            onChange={(event) => setNewName(event.target.value)}
            value={newName}
          />
          <TextField
            error={newFieldErrors.openingBalance && errors[newFieldErrors.openingBalance]}
            hint={t.openingBalanceNewHint}
            id="new-account-opening-balance"
            inputMode="decimal"
            label={t.openingBalanceOptional}
            name="opening_balance"
            onChange={(event) => setNewOpeningBalance(event.target.value)}
            value={newOpeningBalance}
          />
          {newFormError ? (
            <p className="text-sm font-medium text-danger" role="alert">
              {errorText(errors, newFormError)}
            </p>
          ) : null}
          <div>
            <Button disabled={creating} type="submit">
              {creating ? common.creating : t.create}
            </Button>
          </div>
        </form>
      </section>

      <section
        aria-labelledby="account-list-heading"
        className="flex flex-col gap-4"
      >
        <h2 className="heading" id="account-list-heading">
          {t.listHeading}
        </h2>
        {accounts.length === 0 ? (
          <EmptyState
            description={t.emptyDescription}
            title={common.noAccountsTitle}
          />
        ) : (
          <ul className="rows">
            {accounts.map((account) => {
              const editing = editingId === account.id;
              const confirming = confirmingId === account.id;
              return (
                <li
                  className="py-4"
                  key={account.id}
                >
                  {editing ? (
                    <form
                      className="flex flex-col gap-3"
                      noValidate
                      onSubmit={(event) => handleUpdate(event, account)}
                    >
                      <TextField
                        autoFocus
                        error={editFieldErrors.name && errors[editFieldErrors.name]}
                        id={`edit-account-name-${account.id}`}
                        label={common.newNameFor(account.name)}
                        maxLength={MAX_NAME_LENGTH}
                        name="name"
                        onChange={(event) => setEditName(event.target.value)}
                        value={editName}
                      />
                      <TextField
                        error={editFieldErrors.openingBalance && errors[editFieldErrors.openingBalance]}
                        hint={t.openingBalanceHint}
                        id={`edit-account-opening-${account.id}`}
                        inputMode="decimal"
                        label={t.openingBalanceFor(account.name)}
                        name="opening_balance"
                        onChange={(event) =>
                          setEditOpeningBalance(event.target.value)
                        }
                        value={editOpeningBalance}
                      />
                      {editFormError ? (
                        <p
                          className="text-sm font-medium text-danger"
                          role="alert"
                        >
                          {errorText(errors, editFormError)}
                        </p>
                      ) : null}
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
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex flex-col gap-1">
                        <p className="font-medium">
                          {account.name}
                          {account.is_default ? (
                            <span className="ml-2 border border-line-strong px-1.5 py-0.5 text-xs font-normal text-muted">
                              {t.defaultBadge}
                            </span>
                          ) : null}
                        </p>
                        <p className="text-sm text-muted tabular-nums">
                          {t.openingBalance}: {formatAmount(account.opening_balance)} COP
                        </p>
                        <p className="text-lg font-medium tracking-tight tabular-nums">
                          {t.currentBalance}: {formatAmount(account.balance)} COP
                        </p>
                        {account.is_default ? (
                          <p className="text-sm text-muted">
                            {t.defaultNote}
                          </p>
                        ) : null}
                      </div>
                      <div className="-mt-2 -mr-3 ml-auto flex flex-wrap">
                        <Button
                          aria-label={common.editItem(account.name)}
                          onClick={() => startEdit(account)}
                          variant="ghost"
                        >
                          {common.edit}
                        </Button>
                        {account.is_default ? null : (
                          <Button
                            aria-label={common.deleteItem(account.name)}
                            onClick={() => {
                              setConfirmingId(account.id);
                              setDeleteError(null);
                              setEditingId(null);
                            }}
                            variant="ghost"
                          >
                            {common.delete}
                          </Button>
                        )}
                      </div>
                    </div>
                  )}

                  {confirming && !editing ? (
                    <div className="mt-3 flex flex-col gap-3 bg-panel p-4">
                      <p>{common.confirmDeleteItem(account.name)}</p>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          disabled={deleting}
                          onClick={() => handleDelete(account)}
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

      {accounts.length > 0 ? (
        <section
          aria-labelledby="balance-history-heading"
          className="flex flex-col gap-4"
        >
        <h2 className="heading" id="balance-history-heading">
          {t.history}
        </h2>
        <SelectField
          id="history-account"
          label={t.historyAccount}
          name="account"
          onChange={(event) => selectHistoryAccount(event.target.value)}
          value={selectedAccountId}
        >
          {accounts.map((account) => (
            <option key={account.id} value={account.id}>
              {account.name}
              {account.is_default ? common.defaultSuffix : ""}
            </option>
          ))}
        </SelectField>
        {historyError ? (
          <ErrorState
            description={historyError}
            title={t.historyFailedTitle}
          />
        ) : !history ? (
          <LoadingState title={t.historyLoading} />
        ) : (
          <>
            <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div>
                <dt className="text-sm text-muted">
                  {t.openingBalance}
                </dt>
                <dd className="font-medium tabular-nums">
                  {formatAmount(history.opening_balance)} {history.currency}
                </dd>
              </div>
              <div>
                <dt className="text-sm text-muted">
                  {history.date_to
                    ? t.balanceAt(formatDate(history.date_to, locale))
                    : t.currentBalance}
                </dt>
                <dd className="font-medium tabular-nums">
                  {formatAmount(history.balance)} {history.currency}
                </dd>
              </div>
            </dl>
            {history.by_period.length === 0 ? (
              <EmptyState
                description={t.historyEmptyDescription}
                title={t.historyEmptyTitle}
              />
            ) : (
              <ul className="rows">
                {history.by_period.map((point) => (
                  <li
                    className="flex flex-wrap items-center justify-between gap-2 py-3"
                    key={point.period}
                  >
                    <span>{formatMonthTitle(point.period, locale)}</span>
                    <span className="font-medium tabular-nums">
                      {formatAmount(point.balance)} {history.currency}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
        </section>
      ) : null}
    </div>
  );
}

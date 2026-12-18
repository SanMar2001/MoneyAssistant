"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/button";
import { SelectField } from "@/components/select-field";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { TextField } from "@/components/text-field";
import { callApi, type ApiResult } from "@/lib/api/browser";
import type { Account, AccountBalanceHistory } from "@/lib/api/types";

const MAX_NAME_LENGTH = 100;
const OPENING_BALANCE = /^-?\d{1,12}(\.\d{1,2})?$/;
const TOO_MANY_DECIMALS = /^-?\d{1,12}\.\d{3,}$/;

const ERROR_MESSAGES: Record<string, string> = {
  duplicate_account: "An account with that name already exists.",
  default_account: "The default account cannot be deleted.",
  account_in_use:
    "This account has movements and cannot be deleted. Delete or move its movements first.",
  invalid_account: "Check the account name and opening balance.",
  network: "Could not reach the server. Check your connection and try again.",
  forbidden: "You do not have permission to change accounts (403).",
  forbidden_origin:
    "This request was blocked for security reasons. Reload the page and try again.",
  not_found: "That account no longer exists. Reload the page.",
  upstream_timeout: "The server took too long to respond. Try again.",
  upstream_unavailable: "The server is unavailable. Try again shortly.",
};

type FieldErrors = Partial<Record<"name" | "openingBalance", string>>;

function messageFor(result: Extract<ApiResult, { ok: false }>): string {
  return ERROR_MESSAGES[result.code] ?? "Could not save the change. Try again.";
}

function nameError(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) {
    return "Enter an account name.";
  }
  if (trimmed.length > MAX_NAME_LENGTH) {
    return `Use at most ${MAX_NAME_LENGTH} characters.`;
  }
  return null;
}

function openingBalanceError(value: string, optional: boolean): string | null {
  const trimmed = value.trim();
  if (!trimmed) {
    return optional ? null : "Enter an opening balance.";
  }
  if (TOO_MANY_DECIMALS.test(trimmed)) {
    return "Use at most 2 decimal places.";
  }
  if (!OPENING_BALANCE.test(trimmed)) {
    return "Use digits with up to 2 decimals, for example -25.56.";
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
      setNewFormError(messageFor(result));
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
      setEditFormError(messageFor(result));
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
      setDeleteError(messageFor(result));
      return;
    }
    setConfirmingId(null);
    router.refresh();
  }

  function selectHistoryAccount(id: string) {
    router.push(`/accounts?account=${encodeURIComponent(id)}`);
  }

  return (
    <div className="flex flex-col gap-8">
      <section
        aria-labelledby="new-account-heading"
        className="flex flex-col gap-3"
      >
        <h2 className="text-lg font-semibold" id="new-account-heading">
          New account
        </h2>
        <form className="flex flex-col gap-3" noValidate onSubmit={handleCreate}>
          <TextField
            autoFocus
            error={newFieldErrors.name}
            hint="1–100 characters; leading and trailing spaces are ignored."
            id="new-account-name"
            label="Account name"
            maxLength={MAX_NAME_LENGTH}
            name="name"
            onChange={(event) => setNewName(event.target.value)}
            value={newName}
          />
          <TextField
            error={newFieldErrors.openingBalance}
            hint="Optional. Exact decimal, up to 2 places; may be negative. Defaults to 0.00 COP."
            id="new-account-opening-balance"
            inputMode="decimal"
            label="Opening balance (optional)"
            name="opening_balance"
            onChange={(event) => setNewOpeningBalance(event.target.value)}
            value={newOpeningBalance}
          />
          {newFormError ? (
            <p className="text-sm text-red-600 dark:text-red-400" role="alert">
              {newFormError}
            </p>
          ) : null}
          <div>
            <Button disabled={creating} type="submit">
              {creating ? "Creating…" : "Create account"}
            </Button>
          </div>
        </form>
      </section>

      <section
        aria-labelledby="account-list-heading"
        className="flex flex-col gap-3"
      >
        <h2 className="text-lg font-semibold" id="account-list-heading">
          Your accounts
        </h2>
        {accounts.length === 0 ? (
          <EmptyState
            description="Create an account above to start tracking your balances."
            title="No accounts yet"
          />
        ) : (
          <ul className="flex flex-col gap-2">
            {accounts.map((account) => {
              const editing = editingId === account.id;
              const confirming = confirmingId === account.id;
              return (
                <li
                  className="rounded border border-zinc-200 p-3 dark:border-zinc-800"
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
                        error={editFieldErrors.name}
                        id={`edit-account-name-${account.id}`}
                        label={`New name for ${account.name}`}
                        maxLength={MAX_NAME_LENGTH}
                        name="name"
                        onChange={(event) => setEditName(event.target.value)}
                        value={editName}
                      />
                      <TextField
                        error={editFieldErrors.openingBalance}
                        hint="Exact decimal, up to 2 places; may be negative."
                        id={`edit-account-opening-${account.id}`}
                        inputMode="decimal"
                        label={`Opening balance for ${account.name}`}
                        name="opening_balance"
                        onChange={(event) =>
                          setEditOpeningBalance(event.target.value)
                        }
                        value={editOpeningBalance}
                      />
                      {editFormError ? (
                        <p
                          className="text-sm text-red-600 dark:text-red-400"
                          role="alert"
                        >
                          {editFormError}
                        </p>
                      ) : null}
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
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex flex-col gap-1">
                        <p className="font-medium">
                          {account.name}
                          {account.is_default ? (
                            <span className="ml-2 text-sm font-normal text-zinc-600 dark:text-zinc-400">
                              Default account
                            </span>
                          ) : null}
                        </p>
                        <p className="text-sm text-zinc-600 dark:text-zinc-400">
                          Opening balance: {account.opening_balance} COP
                        </p>
                        <p className="text-sm text-zinc-600 dark:text-zinc-400">
                          Current balance: {account.balance} COP
                        </p>
                        {account.is_default ? (
                          <p className="text-sm text-zinc-600 dark:text-zinc-400">
                            The default account cannot be deleted.
                          </p>
                        ) : null}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          aria-label={`Edit ${account.name}`}
                          onClick={() => startEdit(account)}
                          variant="secondary"
                        >
                          Edit
                        </Button>
                        {account.is_default ? null : (
                          <Button
                            aria-label={`Delete ${account.name}`}
                            onClick={() => {
                              setConfirmingId(account.id);
                              setDeleteError(null);
                              setEditingId(null);
                            }}
                            variant="secondary"
                          >
                            Delete
                          </Button>
                        )}
                      </div>
                    </div>
                  )}

                  {confirming && !editing ? (
                    <div className="mt-3 flex flex-col gap-2 border-t border-zinc-200 pt-3 dark:border-zinc-800">
                      <p>Delete “{account.name}”? This cannot be undone.</p>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          disabled={deleting}
                          onClick={() => handleDelete(account)}
                        >
                          {deleting ? "Deleting…" : "Yes, delete"}
                        </Button>
                        <Button
                          onClick={() => setConfirmingId(null)}
                          variant="secondary"
                        >
                          Keep account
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

      {accounts.length > 0 ? (
        <section
          aria-labelledby="balance-history-heading"
          className="flex flex-col gap-3"
        >
        <h2 className="text-lg font-semibold" id="balance-history-heading">
          Balance history
        </h2>
        <SelectField
          id="history-account"
          label="Balance history account"
          name="account"
          onChange={(event) => selectHistoryAccount(event.target.value)}
          value={selectedAccountId}
        >
          {accounts.map((account) => (
            <option key={account.id} value={account.id}>
              {account.name}
              {account.is_default ? " (default)" : ""}
            </option>
          ))}
        </SelectField>
        {historyError ? (
          <ErrorState
            description={historyError}
            title="Could not load the balance history"
          />
        ) : !history ? (
          <LoadingState title="Loading balance history…" />
        ) : (
          <>
            <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div>
                <dt className="text-sm text-zinc-600 dark:text-zinc-400">
                  Opening balance
                </dt>
                <dd className="font-medium tabular-nums">
                  {history.opening_balance} {history.currency}
                </dd>
              </div>
              <div>
                <dt className="text-sm text-zinc-600 dark:text-zinc-400">
                  {history.date_to
                    ? `Balance at ${history.date_to}`
                    : "Current balance"}
                </dt>
                <dd className="font-medium tabular-nums">
                  {history.balance} {history.currency}
                </dd>
              </div>
            </dl>
            {history.by_period.length === 0 ? (
              <EmptyState
                description="Movements on this account will appear here by month."
                title="No balance history yet"
              />
            ) : (
              <ul className="flex flex-col gap-2">
                {history.by_period.map((point) => (
                  <li
                    className="flex items-center justify-between gap-2 rounded border border-zinc-200 p-3 dark:border-zinc-800"
                    key={point.period}
                  >
                    <span>{point.period}</span>
                    <span className="font-medium tabular-nums">
                      {point.balance} {history.currency}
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

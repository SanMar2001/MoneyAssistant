import { redirect } from "next/navigation";

import { Page } from "@/components/page";
import { ErrorState } from "@/components/states";
import {
  ApiError,
  getAccountBalanceHistory,
  listAccounts,
} from "@/lib/api/client";
import type { Account, AccountBalanceHistory } from "@/lib/api/types";
import { getSessionToken } from "@/lib/auth/session";
import type { Messages } from "@/lib/i18n";
import { getMessages } from "@/lib/i18n/server";

import { AccountsManager } from "./accounts-manager";

type AccountsQuery = { account?: string | string[] };

function loadErrorMessage(error: ApiError, t: Messages): string {
  if (error.kind === "timeout") {
    return t.common.loadTimeout;
  }
  if (error.kind === "network") {
    return t.common.loadNetwork;
  }
  return t.accounts.loadFailed;
}

function historyErrorMessage(error: ApiError, t: Messages): string {
  if (error.kind === "forbidden") {
    return t.accounts.historyForbidden;
  }
  if (error.kind === "timeout") {
    return t.common.loadTimeout;
  }
  if (error.kind === "network") {
    return t.common.loadNetwork;
  }
  if (error.status === 404) {
    return t.accounts.errors.not_found;
  }
  return t.accounts.historyFailed;
}

export default async function AccountsPage({
  searchParams,
}: {
  searchParams: Promise<AccountsQuery>;
}) {
  const token = await getSessionToken();
  if (!token) {
    redirect("/login");
  }
  const t = await getMessages();

  let accounts: Account[];
  try {
    accounts = await listAccounts(token);
  } catch (error) {
    if (error instanceof ApiError) {
      if (error.kind === "unauthorized") {
        redirect("/api/session/expired");
      }
      if (error.kind === "forbidden") {
        return (
          <Page title={t.accounts.title}>
            <ErrorState
              description={t.accounts.forbidden}
              title={t.common.accessDenied}
            />
          </Page>
        );
      }
      return (
        <Page title={t.accounts.title}>
          <ErrorState
            description={loadErrorMessage(error, t)}
            title={t.accounts.loadFailedTitle}
          />
        </Page>
      );
    }
    throw error;
  }

  const query = await searchParams;
  const requested = Array.isArray(query.account)
    ? query.account[0]
    : query.account;
  const selected =
    accounts.find((account) => account.id === requested) ??
    accounts.find((account) => account.is_default) ??
    accounts[0] ??
    null;

  let history: AccountBalanceHistory | null = null;
  let historyError: string | null = null;
  if (selected) {
    try {
      history = await getAccountBalanceHistory(token, selected.id);
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.kind === "unauthorized") {
          redirect("/api/session/expired");
        }
        historyError = historyErrorMessage(error, t);
      } else {
        throw error;
      }
    }
  }

  return (
    <Page
      description={t.accounts.description}
      title={t.accounts.title}
    >
      <AccountsManager
        accounts={accounts}
        history={history}
        historyError={historyError}
        selectedAccountId={selected?.id ?? ""}
      />
    </Page>
  );
}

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

import { AccountsManager } from "./accounts-manager";

type AccountsQuery = { account?: string | string[] };

function loadErrorMessage(error: ApiError): string {
  if (error.kind === "timeout") {
    return "The server took too long to respond. Try again.";
  }
  if (error.kind === "network") {
    return "Could not reach the backend. Check that it is running and try again.";
  }
  return "Could not load your accounts. Try again later.";
}

function historyErrorMessage(error: ApiError): string {
  if (error.kind === "forbidden") {
    return "You do not have permission to view this balance history (403).";
  }
  if (error.kind === "timeout") {
    return "The server took too long to respond. Try again.";
  }
  if (error.kind === "network") {
    return "Could not reach the backend. Check that it is running and try again.";
  }
  if (error.status === 404) {
    return "That account no longer exists. Reload the page.";
  }
  return "Could not load the balance history. Try again later.";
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
          <Page title="Accounts">
            <ErrorState
              description="You do not have permission to view accounts (403)."
              title="Access denied"
            />
          </Page>
        );
      }
      return (
        <Page title="Accounts">
          <ErrorState
            description={loadErrorMessage(error)}
            title="Could not load your accounts"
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
        historyError = historyErrorMessage(error);
      } else {
        throw error;
      }
    }
  }

  return (
    <Page
      description="Track your balances, opening balances, and monthly history. Only you can see and change your accounts."
      title="Accounts"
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

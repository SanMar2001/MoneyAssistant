import { redirect } from "next/navigation";

import { Page } from "@/components/page";
import { ErrorState } from "@/components/states";
import {
  ApiError,
  listAccounts,
  listCategories,
  listRecurringMovements,
} from "@/lib/api/client";
import type { Account, Category, RecurringMovement } from "@/lib/api/types";
import { getSessionToken } from "@/lib/auth/session";
import type { Messages } from "@/lib/i18n";
import { getMessages } from "@/lib/i18n/server";

import { RecurringMovementsManager } from "./recurring-movements-manager";

function loadErrorMessage(error: ApiError, t: Messages): string {
  if (error.kind === "timeout") {
    return t.common.loadTimeout;
  }
  if (error.kind === "network") {
    return t.common.loadNetwork;
  }
  return t.recurring.loadFailed;
}

function localDateString(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export default async function RecurringMovementsPage() {
  const token = await getSessionToken();
  if (!token) {
    redirect("/login");
  }
  const t = await getMessages();

  let recurringMovements: RecurringMovement[];
  let categories: Category[];
  let accounts: Account[];
  try {
    [recurringMovements, categories, accounts] = await Promise.all([
      listRecurringMovements(token),
      listCategories(token),
      listAccounts(token),
    ]);
  } catch (error) {
    if (error instanceof ApiError) {
      if (error.kind === "unauthorized") {
        redirect("/api/session/expired");
      }
      if (error.kind === "forbidden") {
        return (
          <Page title={t.recurring.title}>
            <ErrorState
              description={t.recurring.forbidden}
              title={t.common.accessDenied}
            />
          </Page>
        );
      }
      return (
        <Page title={t.recurring.title}>
          <ErrorState
            description={loadErrorMessage(error, t)}
            title={t.recurring.loadFailedTitle}
          />
        </Page>
      );
    }
    throw error;
  }

  return (
    <Page
      description={t.recurring.description}
      title={t.recurring.title}
    >
      <RecurringMovementsManager
        accounts={accounts}
        categories={categories}
        defaultDate={localDateString()}
        recurringMovements={recurringMovements}
      />
    </Page>
  );
}

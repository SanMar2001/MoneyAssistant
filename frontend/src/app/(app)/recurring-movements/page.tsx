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

import { RecurringMovementsManager } from "./recurring-movements-manager";

function loadErrorMessage(error: ApiError): string {
  if (error.kind === "timeout") {
    return "The server took too long to respond. Try again.";
  }
  if (error.kind === "network") {
    return "Could not reach the backend. Check that it is running and try again.";
  }
  return "Could not load your recurring movements. Try again later.";
}

function localDateString(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export default async function RecurringMovementsPage() {
  const token = await getSessionToken();
  if (!token) {
    redirect("/login");
  }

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
          <Page title="Recurring movements">
            <ErrorState
              description="You do not have permission to view recurring movements (403)."
              title="Access denied"
            />
          </Page>
        );
      }
      return (
        <Page title="Recurring movements">
          <ErrorState
            description={loadErrorMessage(error)}
            title="Could not load your recurring movements"
          />
        </Page>
      );
    }
    throw error;
  }

  return (
    <Page
      description="Define monthly income and expense templates and generate due occurrences up to today. Only you can see and change them."
      title="Recurring movements"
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

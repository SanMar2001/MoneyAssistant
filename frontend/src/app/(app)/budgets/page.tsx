import { redirect } from "next/navigation";

import { Page } from "@/components/page";
import { ErrorState } from "@/components/states";
import { ApiError, listBudgets, listCategories } from "@/lib/api/client";
import type { Budget, Category } from "@/lib/api/types";
import { getSessionToken } from "@/lib/auth/session";
import type { Messages } from "@/lib/i18n";
import { getMessages } from "@/lib/i18n/server";

import { BudgetsManager } from "./budgets-manager";

function loadErrorMessage(error: ApiError, t: Messages): string {
  if (error.kind === "timeout") {
    return t.common.loadTimeout;
  }
  if (error.kind === "network") {
    return t.common.loadNetwork;
  }
  return t.budgets.loadFailed;
}

function currentMonth(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

export default async function BudgetsPage() {
  const token = await getSessionToken();
  if (!token) {
    redirect("/login");
  }
  const t = await getMessages();

  let budgets: Budget[];
  let categories: Category[];
  try {
    [budgets, categories] = await Promise.all([
      listBudgets(token),
      listCategories(token),
    ]);
  } catch (error) {
    if (error instanceof ApiError) {
      if (error.kind === "unauthorized") {
        redirect("/api/session/expired");
      }
      if (error.kind === "forbidden") {
        return (
          <Page title={t.budgets.title}>
            <ErrorState
              description={t.budgets.forbidden}
              title={t.common.accessDenied}
            />
          </Page>
        );
      }
      return (
        <Page title={t.budgets.title}>
          <ErrorState
            description={loadErrorMessage(error, t)}
            title={t.budgets.loadFailedTitle}
          />
        </Page>
      );
    }
    throw error;
  }

  return (
    <Page
      description={t.budgets.description}
      title={t.budgets.title}
    >
      <BudgetsManager
        budgets={budgets}
        categories={categories}
        defaultPeriod={currentMonth()}
      />
    </Page>
  );
}

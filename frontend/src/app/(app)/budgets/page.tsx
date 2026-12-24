import { redirect } from "next/navigation";

import { MonthNav } from "@/components/month-nav";
import { Page } from "@/components/page";
import { ErrorState } from "@/components/states";
import { ApiError, listBudgets, listCategories } from "@/lib/api/client";
import type { Budget, Category } from "@/lib/api/types";
import { getSessionToken } from "@/lib/auth/session";
import { messages, type Messages } from "@/lib/i18n";
import { getLocale } from "@/lib/i18n/server";
import { currentMonth, validMonth } from "@/lib/months";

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

export default async function BudgetsPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string | string[] }>;
}) {
  const token = await getSessionToken();
  if (!token) {
    redirect("/login");
  }
  const locale = await getLocale();
  const t = messages[locale];
  const requestedMonth = [(await searchParams).month].flat()[0];
  const month = validMonth(requestedMonth) ? requestedMonth : currentMonth();

  let budgets: Budget[];
  let categories: Category[];
  try {
    [budgets, categories] = await Promise.all([
      listBudgets(token, month),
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
      <MonthNav
        href={(target) => `/budgets?month=${target}`}
        labels={t.home}
        locale={locale}
        month={month}
      />
      {/* The key restarts the form in the month being shown. */}
      <BudgetsManager
        budgets={budgets}
        categories={categories}
        key={month}
        month={month}
      />
    </Page>
  );
}

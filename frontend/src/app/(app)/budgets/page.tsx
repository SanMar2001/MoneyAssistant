import { redirect } from "next/navigation";

import { Page } from "@/components/page";
import { ErrorState } from "@/components/states";
import { ApiError, listBudgets, listCategories } from "@/lib/api/client";
import type { Budget, Category } from "@/lib/api/types";
import { getSessionToken } from "@/lib/auth/session";

import { BudgetsManager } from "./budgets-manager";

function loadErrorMessage(error: ApiError): string {
  if (error.kind === "timeout") {
    return "The server took too long to respond. Try again.";
  }
  if (error.kind === "network") {
    return "Could not reach the backend. Check that it is running and try again.";
  }
  return "Could not load your budgets. Try again later.";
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
          <Page title="Budgets">
            <ErrorState
              description="You do not have permission to view budgets (403)."
              title="Access denied"
            />
          </Page>
        );
      }
      return (
        <Page title="Budgets">
          <ErrorState
            description={loadErrorMessage(error)}
            title="Could not load your budgets"
          />
        </Page>
      );
    }
    throw error;
  }

  return (
    <Page
      description="Set monthly spending limits per category. Spent and remaining amounts come from your recorded expenses."
      title="Budgets"
    >
      <BudgetsManager
        budgets={budgets}
        categories={categories}
        defaultPeriod={currentMonth()}
      />
    </Page>
  );
}

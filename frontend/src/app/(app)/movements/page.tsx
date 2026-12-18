import { redirect } from "next/navigation";

import { Page } from "@/components/page";
import { ErrorState } from "@/components/states";
import { ApiError, listAccounts, listCategories, listMovements } from "@/lib/api/client";
import type { Account, Category, Movement } from "@/lib/api/types";
import { getSessionToken } from "@/lib/auth/session";

import { MovementsManager } from "./movements-manager";

function loadErrorMessage(error: ApiError): string {
  if (error.kind === "timeout") {
    return "The server took too long to respond. Try again.";
  }
  if (error.kind === "network") {
    return "Could not reach the backend. Check that it is running and try again.";
  }
  return "Could not load your movements. Try again later.";
}

function localDateString(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export default async function MovementsPage() {
  const token = await getSessionToken();
  if (!token) {
    redirect("/login");
  }

  let movements: Movement[];
  let categories: Category[];
  let accounts: Account[];
  try {
    [movements, categories, accounts] = await Promise.all([
      listMovements(token),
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
          <Page title="Movements">
            <ErrorState
              description="You do not have permission to view movements (403)."
              title="Access denied"
            />
          </Page>
        );
      }
      return (
        <Page title="Movements">
          <ErrorState
            description={loadErrorMessage(error)}
            title="Could not load your movements"
          />
        </Page>
      );
    }
    throw error;
  }

  return (
    <Page
      description="Record incomes, expenses and transfers. Only you can see and change them."
      title="Movements"
    >
      <MovementsManager
        categories={categories}
      accounts={accounts}
        defaultDate={localDateString()}
        movements={movements}
      />
    </Page>
  );
}

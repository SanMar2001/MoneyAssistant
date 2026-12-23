import { redirect } from "next/navigation";

import { Page } from "@/components/page";
import { ErrorState } from "@/components/states";
import { ApiError, listAccounts, listCategories, listMovements } from "@/lib/api/client";
import type { Account, Category, Movement } from "@/lib/api/types";
import { getSessionToken } from "@/lib/auth/session";
import type { Messages } from "@/lib/i18n";
import { getMessages } from "@/lib/i18n/server";

import { MovementsManager } from "./movements-manager";

function loadErrorMessage(error: ApiError, t: Messages): string {
  if (error.kind === "timeout") {
    return t.common.loadTimeout;
  }
  if (error.kind === "network") {
    return t.common.loadNetwork;
  }
  return t.movements.loadFailed;
}

function localDateString(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export default async function MovementsPage() {
  const token = await getSessionToken();
  if (!token) {
    redirect("/login");
  }
  const t = await getMessages();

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
          <Page title={t.movements.title}>
            <ErrorState
              description={t.movements.forbidden}
              title={t.common.accessDenied}
            />
          </Page>
        );
      }
      return (
        <Page title={t.movements.title}>
          <ErrorState
            description={loadErrorMessage(error, t)}
            title={t.movements.loadFailedTitle}
          />
        </Page>
      );
    }
    throw error;
  }

  return (
    <Page
      description={t.movements.description}
      title={t.movements.title}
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

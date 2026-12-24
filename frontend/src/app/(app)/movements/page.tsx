import { redirect } from "next/navigation";

import { Page } from "@/components/page";
import { ErrorState } from "@/components/states";
import { ApiError, listAccounts, listCategories, listMovements } from "@/lib/api/client";
import type { Account, Category, Movement } from "@/lib/api/types";
import { getSessionToken } from "@/lib/auth/session";
import type { Messages } from "@/lib/i18n";
import { getMessages } from "@/lib/i18n/server";
import { currentMonth, monthBounds, validMonth } from "@/lib/months";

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

const TYPES = ["income", "expense", "transfer"];
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

// A real calendar date, so the backend never sees an impossible one.
function validDate(value: string): boolean {
  const date = new Date(`${value}T00:00:00Z`);
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(date.getTime()) &&
    date.toISOString().startsWith(value)
  );
}

// Anything unexpected in the URL counts as "no filter".
function parseQuery(query: Record<string, string | string[] | undefined>) {
  const one = (name: string) => [query[name]].flat()[0] ?? "";
  return {
    month: validMonth(one("month")) ? one("month") : currentMonth(),
    type: TYPES.includes(one("type")) ? one("type") : "",
    categoryId: UUID.test(one("category_id")) ? one("category_id") : "",
    accountId: UUID.test(one("account_id")) ? one("account_id") : "",
    from: validDate(one("date_from")) ? one("date_from") : "",
    to: validDate(one("date_to")) ? one("date_to") : "",
  };
}

export default async function MovementsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const token = await getSessionToken();
  if (!token) {
    redirect("/login");
  }
  const t = await getMessages();
  const filters = parseQuery(await searchParams);
  // A date range, open on either side, replaces the month.
  const { from, to } =
    filters.from || filters.to ? filters : monthBounds(filters.month);
  const inverted = Boolean(from && to && from > to);

  let movements: Movement[];
  let categories: Category[];
  let accounts: Account[];
  try {
    [movements, categories, accounts] = await Promise.all([
      // The backend rejects an inverted range; it simply matches nothing.
      inverted
        ? []
        : listMovements(token, {
            date_from: from,
            date_to: to,
            type: filters.type,
            category_id: filters.categoryId,
            account_id: filters.accountId,
          }),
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
        filters={filters}
        movements={movements}
      />
    </Page>
  );
}

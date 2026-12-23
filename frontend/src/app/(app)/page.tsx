import Link from "next/link";
import { redirect } from "next/navigation";

import { BudgetProgress } from "@/components/budget-progress";
import { BalanceDiagram } from "@/components/line-art";
import { MovementIcon } from "@/components/money";
import { Page } from "@/components/page";
import { EmptyState, ErrorState } from "@/components/states";
import { ApiError, getMovementSummary, listBudgets, listCategories } from "@/lib/api/client";
import type { Budget, Category, MovementSummary } from "@/lib/api/types";
import { getSessionToken } from "@/lib/auth/session";
import { formatMonth, formatMonthTitle } from "@/lib/dates";
import { formatCop } from "@/lib/format";
import { messages, type Locale, type Messages } from "@/lib/i18n";
import { getLocale } from "@/lib/i18n/server";

type MonthQuery = { month?: string | string[] };

function currentMonth(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

function validMonth(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) {
    return false;
  }
  const year = Number(value.slice(0, 4));
  return year >= 1000 && year <= 9998;
}

function monthBounds(month: string): { from: string; to: string } {
  const [year, monthNumber] = month.split("-").map(Number);
  const lastDay = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  const monthPart = String(monthNumber).padStart(2, "0");
  return {
    from: `${year}-${monthPart}-01`,
    to: `${year}-${monthPart}-${String(lastDay).padStart(2, "0")}`,
  };
}

function shiftMonth(month: string, amount: number): string {
  const [year, monthNumber] = month.split("-").map(Number);
  const date = new Date(Date.UTC(year, monthNumber - 1 + amount, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

function monthLink(
  month: string,
  label: string,
  direction: "previous" | "next",
  locale: Locale,
) {
  return (
    <Link
      aria-label={`${label}: ${formatMonthTitle(month, locale)}`}
      className="grid size-11 place-items-center rounded-full text-muted transition-colors hover:bg-panel hover:text-ink"
      href={`/?month=${month}`}
      rel={direction === "previous" ? "prev" : "next"}
    >
      <span aria-hidden="true">{direction === "previous" ? "←" : "→"}</span>
    </Link>
  );
}

function Amount({ value }: { value: string }) {
  return <span className="tabular-nums">{formatCop(value)}</span>;
}

function SummaryError({ error, t }: { error: ApiError; t: Messages }) {
  if (error.kind === "forbidden") {
    return (
      <Page title={t.home.title}>
        <ErrorState
          description={t.home.forbidden}
          title={t.common.accessDenied}
        />
      </Page>
    );
  }

  const description =
    error.kind === "timeout"
      ? t.common.loadTimeout
      : error.kind === "network"
        ? t.common.loadNetwork
        : t.home.loadFailed;

  return (
    <Page title={t.home.title}>
      <ErrorState description={description} title={t.home.loadFailedTitle} />
    </Page>
  );
}

function Metric({
  label,
  type,
  value,
}: {
  label: string;
  type?: "income" | "expense";
  value: string;
}) {
  return (
    <div className="panel flex flex-col gap-3">
      <dt className="flex min-h-8 items-center gap-2 text-sm text-muted">
        {type ? <MovementIcon type={type} /> : null}
        {label}
      </dt>
      <dd className="text-2xl font-medium tracking-tight wrap-anywhere tabular-nums">
        <Amount value={value} />
      </dd>
    </div>
  );
}

function CategoryGroup({
  title,
  rows,
  emptyText,
}: {
  title: string;
  rows: MovementSummary["by_category"];
  emptyText: string;
}) {
  return (
    <section className="flex flex-col gap-3">
      <h3 className="text-sm text-muted">{title}</h3>
      {rows.length === 0 ? (
        <p className="text-sm text-muted">{emptyText}</p>
      ) : (
        <ul className="rows">
          {rows.map((row) => (
            <li
              className="flex items-baseline justify-between gap-4 py-3"
              key={`${row.category_id}-${row.type}`}
            >
              <span className="min-w-0 truncate">{row.category_name}</span>
              <span className="shrink-0 text-sm font-medium tabular-nums">
                <Amount value={row.total} />
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function previousMonthMetrics(summary: MovementSummary) {
  return summary.by_period[0] ?? {
    period: "",
    income: "0.00",
    expense: "0.00",
    balance: "0.00",
  };
}

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<MonthQuery>;
}) {
  const token = await getSessionToken();
  if (!token) {
    redirect("/login");
  }
  const locale = await getLocale();
  const t = messages[locale];

  const query = await searchParams;
  const requestedMonth = Array.isArray(query.month) ? query.month[0] : query.month;
  const selectedMonth = validMonth(requestedMonth)
    ? requestedMonth
    : currentMonth();
  const selectedBounds = monthBounds(selectedMonth);
  const previousMonth = shiftMonth(selectedMonth, -1);
  const previousBounds = monthBounds(previousMonth);

  let selectedSummary: MovementSummary;
  let previousSummary: MovementSummary;
  try {
    [selectedSummary, previousSummary] = await Promise.all([
      getMovementSummary(token, selectedBounds.from, selectedBounds.to),
      getMovementSummary(token, previousBounds.from, previousBounds.to),
    ]);
  } catch (error) {
    if (error instanceof ApiError) {
      if (error.kind === "unauthorized") {
        redirect("/api/session/expired");
      }
      return <SummaryError error={error} t={t} />;
    }
    throw error;
  }

  let budgets: Budget[] = [];
  let categories: Category[] = [];
  let budgetError: string | null = null;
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
      budgetError =
        error.kind === "timeout"
          ? t.common.loadTimeout
          : error.kind === "network"
            ? t.common.loadNetwork
            : t.home.budgetsFailed;
    } else {
      throw error;
    }
  }

  const previousMetrics = previousMonthMetrics(previousSummary);
  const monthBudgets = budgets.filter(
    (budget) => budget.period === selectedMonth,
  );
  const categoryNames = new Map(
    categories.map((category) => [category.id, category.name]),
  );
  const incomeCategories = selectedSummary.by_category.filter(
    (row) => row.type === "income",
  );
  const expenseCategories = selectedSummary.by_category.filter(
    (row) => row.type === "expense",
  );
  const hasMovements = selectedSummary.by_category.length > 0;

  return (
    <Page
      description={t.home.description}
      title={t.home.title}
    >
      <nav
        aria-label={t.home.selectMonth}
        className="flex items-center gap-1 border-b border-line pb-2"
      >
        <p aria-live="polite" className="mr-auto font-medium">
          {formatMonthTitle(selectedMonth, locale)}
        </p>
        {monthLink(shiftMonth(selectedMonth, -1), t.home.previousMonth, "previous", locale)}
        {monthLink(shiftMonth(selectedMonth, 1), t.home.nextMonth, "next", locale)}
      </nav>

      {!hasMovements ? (
        <EmptyState
          description={
            <>
              {t.home.emptyDescription}{" "}
              <Link className="link" href="/movements">
                {t.home.emptyLink}
              </Link>
              .
            </>
          }
          title={t.home.emptyTitle(formatMonth(selectedMonth, locale))}
        />
      ) : null}

      <section
        aria-label={t.home.totalsFor(formatMonth(selectedMonth, locale))}
        className="flex flex-col gap-2"
      >
        <div className="panel grid items-center gap-6 lg:grid-cols-[1fr_auto]">
          <div className="flex flex-col gap-2">
            <p className="text-muted">{t.home.netBalance}</p>
            <p
              className={`text-figure font-medium wrap-anywhere tabular-nums ${
                selectedSummary.balance.startsWith("-") ? "text-expense" : ""
              }`}
            >
              <Amount value={selectedSummary.balance} />
            </p>
          </div>
          {hasMovements ? (
            <BalanceDiagram
              expense={selectedSummary.total_expense}
              income={selectedSummary.total_income}
            />
          ) : null}
        </div>
        <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <Metric label={t.home.income} type="income" value={selectedSummary.total_income} />
          <Metric label={t.home.expense} type="expense" value={selectedSummary.total_expense} />
        </dl>
      </section>

      <section className="flex flex-col gap-4" aria-labelledby="comparison-title">
        <div>
          <h2 className="heading" id="comparison-title">
            {t.home.comparison}
          </h2>
          <p className="heading text-muted">
            {t.home.previousMonth}: {formatMonthTitle(previousMonth, locale)}
          </p>
        </div>
        <dl className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <Metric label={t.home.income} type="income" value={previousMetrics.income} />
          <Metric label={t.home.expense} type="expense" value={previousMetrics.expense} />
          <Metric label={t.home.netBalance} value={previousMetrics.balance} />
        </dl>
      </section>

      <section className="flex flex-col gap-5" aria-labelledby="categories-title">
        <div>
          <h2 className="heading" id="categories-title">
            {t.home.byCategory}
          </h2>
          <p className="heading text-muted">
            {t.home.byCategoryHint}
          </p>
        </div>
        {hasMovements ? (
          <div className="grid grid-cols-1 gap-8 sm:grid-cols-2">
            <CategoryGroup
              emptyText={t.home.noIncome}
              rows={incomeCategories}
              title={t.home.income}
            />
            <CategoryGroup
              emptyText={t.home.noExpense}
              rows={expenseCategories}
              title={t.home.expense}
            />
          </div>
        ) : (
          <p className="text-sm text-muted">
            {t.home.noCategoryData}
          </p>
        )}
      </section>

      <section className="flex flex-col gap-3" aria-labelledby="budgets-title">
        <div>
          <h2 className="heading" id="budgets-title">
            {t.home.budgets}
          </h2>
          <p className="heading text-muted">
            {t.home.budgetsHint}{" "}
            <Link className="link" href="/budgets">
              {t.home.manageBudgets}
            </Link>
            .
          </p>
        </div>
        {budgetError ? (
          <ErrorState
            description={budgetError}
            title={t.home.budgetsFailedTitle}
          />
        ) : monthBudgets.length === 0 ? (
          <p className="text-sm text-muted">
            {t.home.noBudgets(formatMonth(selectedMonth, locale))}
          </p>
        ) : (
          <ul className="grid gap-2 sm:grid-cols-2">
            {monthBudgets.map((budget) => (
              <li
                className="panel flex flex-col gap-3"
                key={budget.id}
              >
                <p className="font-medium">
                  {categoryNames.get(budget.category_id) ??
                    t.common.unknownCategory}
                </p>
                <BudgetProgress amount={budget.amount} spent={budget.spent} />
                <dl className="grid grid-cols-1 gap-2 text-sm *:flex *:flex-wrap *:justify-between *:gap-x-3">
                  <div>
                    <dt className="text-muted">
                      {t.home.budget}
                    </dt>
                    <dd className="font-medium tabular-nums">
                      <Amount value={budget.amount} />
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted">
                      {t.home.spent}
                    </dt>
                    <dd className="font-medium tabular-nums">
                      <Amount value={budget.spent} />
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted">
                      {t.home.remaining}
                    </dt>
                    <dd className="font-medium tabular-nums">
                      <Amount value={budget.remaining} />
                    </dd>
                  </div>
                </dl>
              </li>
            ))}
          </ul>
        )}
      </section>
    </Page>
  );
}

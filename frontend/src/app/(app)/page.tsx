import Link from "next/link";
import { redirect } from "next/navigation";

import { Page } from "@/components/page";
import { EmptyState, ErrorState } from "@/components/states";
import { ApiError, getMovementSummary, listBudgets, listCategories } from "@/lib/api/client";
import type { Budget, Category, MovementSummary } from "@/lib/api/types";
import { getSessionToken } from "@/lib/auth/session";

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

function monthLabel(month: string): string {
  const [year, monthNumber] = month.split("-").map(Number);
  const label = new Intl.DateTimeFormat("es-CO", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, monthNumber - 1, 1)));
  return label.charAt(0).toLocaleUpperCase("es-CO") + label.slice(1);
}

function formatCop(value: string): string {
  const [rawWhole = "0", rawFraction = "00"] = value.split(".");
  const negative = rawWhole.startsWith("-");
  const whole = negative ? rawWhole.slice(1) : rawWhole;
  const groupedWhole = new Intl.NumberFormat("es-CO", {
    maximumFractionDigits: 0,
  }).format(BigInt(whole || "0"));
  const fraction = rawFraction.padEnd(2, "0").slice(0, 2);
  return `${negative ? "−" : ""}COP ${groupedWhole},${fraction}`;
}

function monthLink(month: string, label: string, direction: "previous" | "next") {
  return (
    <Link
      aria-label={`${label}: ${monthLabel(month)}`}
      className="rounded border border-zinc-300 px-3 py-2 text-sm font-medium hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-900 dark:border-zinc-700 dark:hover:bg-zinc-800 dark:focus-visible:outline-zinc-100"
      href={`/?month=${month}`}
      rel={direction === "previous" ? "prev" : "next"}
    >
      {label}
    </Link>
  );
}

function Amount({ value }: { value: string }) {
  return <span className="tabular-nums">{formatCop(value)}</span>;
}

function SummaryError({ error }: { error: ApiError }) {
  if (error.kind === "forbidden") {
    return (
      <Page title="Resumen financiero">
        <ErrorState
          description="No tienes permiso para consultar este resumen (403)."
          title="Acceso denegado"
        />
      </Page>
    );
  }

  const description =
    error.kind === "timeout"
      ? "El servidor tardó demasiado en responder. Inténtalo de nuevo."
      : error.kind === "network"
        ? "No se pudo conectar con el backend. Comprueba que esté activo."
        : "No se pudo cargar el resumen. Inténtalo de nuevo más tarde.";

  return (
    <Page title="Resumen financiero">
      <ErrorState description={description} title="No se pudo cargar el resumen" />
    </Page>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-1 border-t border-zinc-200 pt-3 dark:border-zinc-800">
      <dt className="text-sm text-zinc-600 dark:text-zinc-400">{label}</dt>
      <dd className="text-lg font-semibold tabular-nums">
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
      <h3 className="text-base font-semibold">{title}</h3>
      {rows.length === 0 ? (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">{emptyText}</p>
      ) : (
        <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
          {rows.map((row) => (
            <li
              className="flex items-baseline justify-between gap-4 py-3 first:pt-0"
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
      return <SummaryError error={error} />;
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
          ? "El servidor tardó demasiado en responder. Inténtalo de nuevo."
          : error.kind === "network"
            ? "No se pudo conectar con el backend. Comprueba que esté activo."
            : "No se pudieron cargar los presupuestos. Inténtalo de nuevo más tarde.";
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
      description="Ingresos, gastos y balance del mes seleccionado."
      lang="es"
      title="Resumen financiero"
    >
      <nav
        aria-label="Seleccionar mes"
        className="flex items-center justify-between gap-3"
      >
        {monthLink(shiftMonth(selectedMonth, -1), "Mes anterior", "previous")}
        <p aria-live="polite" className="text-center font-semibold">
          {monthLabel(selectedMonth)}
        </p>
        {monthLink(shiftMonth(selectedMonth, 1), "Mes siguiente", "next")}
      </nav>

      {!hasMovements ? (
        <EmptyState
          description={
            <>
              Cuando registres ingresos o gastos, aparecerán aquí. Puedes
              empezar en <Link className="underline underline-offset-2" href="/movements">Movimientos</Link>.
            </>
          }
          title={`No hay movimientos en ${monthLabel(selectedMonth).toLocaleLowerCase("es-CO")}`}
        />
      ) : null}

      <section
        aria-label={`Totales de ${monthLabel(selectedMonth)}`}
        className="flex flex-col gap-5 border-y border-zinc-300 py-5 dark:border-zinc-700"
      >
        <div className="flex flex-col gap-1">
          <p className="text-sm text-zinc-600 dark:text-zinc-400">Balance neto</p>
          <p
            className={`text-3xl font-semibold tracking-tight tabular-nums sm:text-4xl ${
              selectedSummary.balance.startsWith("-")
                ? "text-rose-700 dark:text-rose-400"
                : "text-emerald-800 dark:text-emerald-400"
            }`}
          >
            <Amount value={selectedSummary.balance} />
          </p>
        </div>
        <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Metric label="Ingresos" value={selectedSummary.total_income} />
          <Metric label="Gastos" value={selectedSummary.total_expense} />
        </dl>
      </section>

      <section className="flex flex-col gap-4" aria-labelledby="comparison-title">
        <div>
          <h2 className="text-lg font-semibold" id="comparison-title">
            Comparación mensual
          </h2>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Mes anterior: {monthLabel(previousMonth)}
          </p>
        </div>
        <dl className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Metric label="Ingresos" value={previousMetrics.income} />
          <Metric label="Gastos" value={previousMetrics.expense} />
          <Metric label="Balance neto" value={previousMetrics.balance} />
        </dl>
      </section>

      <section className="flex flex-col gap-5" aria-labelledby="categories-title">
        <div>
          <h2 className="text-lg font-semibold" id="categories-title">
            Movimientos por categoría
          </h2>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Totales del mes en COP
          </p>
        </div>
        {hasMovements ? (
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
            <CategoryGroup
              emptyText="Sin ingresos este mes."
              rows={incomeCategories}
              title="Ingresos"
            />
            <CategoryGroup
              emptyText="Sin gastos este mes."
              rows={expenseCategories}
              title="Gastos"
            />
          </div>
        ) : (
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Aún no hay datos por categoría para este mes.
          </p>
        )}
      </section>

      <section className="flex flex-col gap-3" aria-labelledby="budgets-title">
        <div>
          <h2 className="text-lg font-semibold" id="budgets-title">
            Presupuestos del mes
          </h2>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Límites por categoría en COP.{" "}
            <Link className="underline underline-offset-2" href="/budgets">
              Administrar presupuestos
            </Link>
            .
          </p>
        </div>
        {budgetError ? (
          <ErrorState
            description={budgetError}
            title="No se pudieron cargar los presupuestos"
          />
        ) : monthBudgets.length === 0 ? (
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            No hay presupuestos definidos para{" "}
            {monthLabel(selectedMonth).toLocaleLowerCase("es-CO")}.
          </p>
        ) : (
          <ul className="flex flex-col gap-4">
            {monthBudgets.map((budget) => (
              <li
                className="flex flex-col gap-2 border-t border-zinc-200 pt-3 first:border-t-0 first:pt-0 dark:border-zinc-800"
                key={budget.id}
              >
                <p className="font-medium">
                  {categoryNames.get(budget.category_id) ??
                    "Categoría desconocida"}
                </p>
                <dl className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-3">
                  <div>
                    <dt className="text-zinc-600 dark:text-zinc-400">
                      Presupuesto
                    </dt>
                    <dd className="font-medium tabular-nums">
                      <Amount value={budget.amount} />
                    </dd>
                  </div>
                  <div>
                    <dt className="text-zinc-600 dark:text-zinc-400">
                      Gastado
                    </dt>
                    <dd className="font-medium tabular-nums">
                      <Amount value={budget.spent} />
                    </dd>
                  </div>
                  <div>
                    <dt className="text-zinc-600 dark:text-zinc-400">
                      Restante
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

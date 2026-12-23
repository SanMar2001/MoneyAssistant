"use client";

import { cents } from "@/lib/cents";
import { useMessages } from "@/lib/i18n/client";

// Presentation only: the ratio of two exact backend strings, never a balance.
export function BudgetProgress({
  amount,
  spent,
}: {
  amount: string;
  spent: string;
}) {
  const t = useMessages().budgetProgress;
  const limit = cents(amount);
  const used = cents(spent);
  const percent = limit > BigInt(0) ? Number((used * BigInt(100)) / limit) : 0;
  const over = used > limit;
  const text = `${t.used(percent)}${over ? ` · ${t.over}` : ""}`;

  return (
    <div className="flex flex-col gap-1.5">
      <div
        aria-label={t.label}
        aria-valuemax={100}
        aria-valuemin={0}
        aria-valuenow={Math.min(percent, 100)}
        aria-valuetext={text}
        className="h-1 bg-panel-strong"
        role="meter"
      >
        <div
          className={`h-full origin-left animate-grow ${over ? "bg-danger" : "bg-ink"}`}
          style={{ width: `${Math.min(percent, 100)}%` }}
        />
      </div>
      <p
        aria-hidden="true"
        className={`text-sm tabular-nums ${over ? "font-medium text-danger" : "text-muted"}`}
      >
        {text}
      </p>
    </div>
  );
}

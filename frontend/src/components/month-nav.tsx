import Link from "next/link";

import { formatMonthTitle } from "@/lib/dates";
import type { Locale } from "@/lib/i18n";
import { shiftMonth } from "@/lib/months";

export function MonthNav({
  month,
  locale,
  labels,
  href,
}: {
  month: string;
  locale: Locale;
  labels: { selectMonth: string; previousMonth: string; nextMonth: string };
  href: (month: string) => string;
}) {
  return (
    <nav
      aria-label={labels.selectMonth}
      className="flex items-center gap-1 border-b border-line pb-2"
    >
      <p aria-live="polite" className="mr-auto font-medium">
        {formatMonthTitle(month, locale)}
      </p>
      {[
        { step: -1, label: labels.previousMonth, rel: "prev", arrow: "←" },
        { step: 1, label: labels.nextMonth, rel: "next", arrow: "→" },
      ].map(({ step, label, rel, arrow }) => (
        <Link
          aria-label={`${label}: ${formatMonthTitle(shiftMonth(month, step), locale)}`}
          className="grid size-11 place-items-center rounded-full text-muted transition-colors hover:bg-panel hover:text-ink"
          href={href(shiftMonth(month, step))}
          key={rel}
          rel={rel}
        >
          <span aria-hidden="true">{arrow}</span>
        </Link>
      ))}
    </nav>
  );
}

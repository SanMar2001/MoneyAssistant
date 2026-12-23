import type { ReactNode } from "react";

import type { MovementType } from "@/lib/api/types";

const styles = {
  income: { color: "text-income", sign: "+", path: "M17 7 7 17M7 9v8h8" },
  expense: { color: "text-expense", sign: "−", path: "M7 17 17 7M9 7h8v8" },
  transfer: {
    color: "text-ink",
    sign: "",
    path: "M4 9h15l-4-4M20 15H5l4 4",
  },
} as const;

// Decorative: always pair it with a visible type label.
export function MovementIcon({ type }: { type: MovementType }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-grid size-8 shrink-0 place-items-center rounded-full border border-line-strong ${styles[type].color}`}
    >
      <svg
        className="size-4"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.5"
        viewBox="0 0 24 24"
      >
        <path d={styles[type].path} />
      </svg>
    </span>
  );
}

// Color + sign for an amount already formatted with lib/format.
export function Money({
  children,
  type,
}: {
  children: ReactNode;
  type: MovementType;
}) {
  const { color, sign } = styles[type];
  return (
    <span className={`font-medium tabular-nums ${color}`}>
      {sign ? <span aria-hidden="true">{sign}</span> : null}
      {children}
    </span>
  );
}

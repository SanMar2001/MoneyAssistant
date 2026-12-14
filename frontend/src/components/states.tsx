import type { ReactNode } from "react";

interface StateProps {
  title: string;
  description?: ReactNode;
}

const box = "flex flex-col gap-1 rounded border px-4 py-3";

export function LoadingState({ title = "Loading…" }: { title?: string }) {
  return (
    <div
      aria-busy="true"
      className={`${box} border-zinc-200 dark:border-zinc-800`}
      role="status"
    >
      <p className="font-medium">{title}</p>
    </div>
  );
}

export function EmptyState({ description, title }: StateProps) {
  return (
    <div className={`${box} border-dashed border-zinc-300 dark:border-zinc-700`}>
      <p className="font-medium">{title}</p>
      {description ? (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">{description}</p>
      ) : null}
    </div>
  );
}

export function ErrorState({ description, title }: StateProps) {
  return (
    <div
      className={`${box} border-red-300 dark:border-red-900`}
      role="alert"
    >
      <p className="font-medium">{title}</p>
      {description ? (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">{description}</p>
      ) : null}
    </div>
  );
}

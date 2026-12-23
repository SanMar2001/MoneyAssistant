import type { ReactNode } from "react";

interface StateProps {
  title: string;
  description?: ReactNode;
}

const box = "flex flex-col gap-1 border p-4 sm:p-5";

export function LoadingState({ title }: { title: string }) {
  return (
    <div
      aria-busy="true"
      className={`${box} border-line`}
      role="status"
    >
      <p className="font-medium">{title}</p>
      <span
        aria-hidden="true"
        className="mt-1 h-px overflow-hidden bg-line"
      >
        <span className="block h-full w-1/3 animate-sweep bg-ink" />
      </span>
    </div>
  );
}

export function EmptyState({ description, title }: StateProps) {
  return (
    <div className={`${box} border-dashed border-line-strong`}>
      <p className="font-medium">{title}</p>
      {description ? (
        <p className="text-sm text-muted">{description}</p>
      ) : null}
    </div>
  );
}

export function ErrorState({ description, title }: StateProps) {
  return (
    <div
      className={`${box} border-danger`}
      role="alert"
    >
      <p className="font-medium text-danger">{title}</p>
      {description ? (
        <p className="text-sm text-muted">{description}</p>
      ) : null}
    </div>
  );
}

import type { ReactNode } from "react";

interface PageProps {
  title: string;
  description?: ReactNode;
  /** Keep the title in place and let the content scroll on its own. */
  fill?: boolean;
  children?: ReactNode;
}

export function Page({ children, description, fill, title }: PageProps) {
  return (
    <main
      className={`mx-auto flex w-full max-w-4xl flex-col px-4 sm:px-6 ${
        fill
          ? "min-h-0 flex-1 gap-6 pt-8 pb-4 lg:pt-12"
          : "gap-10 py-8 lg:py-12"
      }`}
      data-fill={fill || undefined}
      id="main-content"
    >
      <div className="flex flex-col gap-1">
        <h1 className="text-3xl font-medium tracking-[-0.035em] text-balance sm:text-4xl">
          {title}
        </h1>
        {description ? (
          <p className="max-w-xl text-lg leading-snug tracking-tight text-muted sm:text-xl">{description}</p>
        ) : null}
      </div>
      {children}
    </main>
  );
}

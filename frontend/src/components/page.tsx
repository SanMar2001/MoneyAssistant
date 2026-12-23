import type { ReactNode } from "react";

interface PageProps {
  title: string;
  description?: ReactNode;
  children?: ReactNode;
}

export function Page({ children, description, title }: PageProps) {
  return (
    <main
      className="mx-auto flex w-full max-w-4xl flex-col gap-10 px-4 py-8 sm:px-6 lg:py-12"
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

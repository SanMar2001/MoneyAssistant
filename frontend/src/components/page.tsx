import type { ReactNode } from "react";

interface PageProps {
  title: string;
  description?: ReactNode;
  children?: ReactNode;
  lang?: string;
}

export function Page({ children, description, lang, title }: PageProps) {
  return (
    <main
      className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-4 py-8 sm:px-6 sm:py-12"
      id="main-content"
      lang={lang}
    >
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
          {title}
        </h1>
        {description ? (
          <p className="text-zinc-600 dark:text-zinc-400">{description}</p>
        ) : null}
      </div>
      {children}
    </main>
  );
}

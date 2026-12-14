import Link from "next/link";
import type { ReactNode } from "react";

import { AppNav } from "@/components/app-nav";
import { LogoutButton } from "@/components/logout-button";

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col">
      <a
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded focus:bg-white focus:px-4 focus:py-2 focus:text-zinc-900 focus:outline-2 focus:outline-offset-2 focus:outline-zinc-900 dark:focus:bg-zinc-900 dark:focus:text-zinc-100 dark:focus:outline-zinc-100"
        href="#main-content"
      >
        Skip to content
      </a>
      <header className="border-b border-zinc-200 dark:border-zinc-800">
        <div className="mx-auto flex w-full max-w-2xl flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-6">
          <Link
            className="rounded font-semibold tracking-tight focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-900 dark:focus-visible:outline-zinc-100"
            href="/"
          >
            MoneyAssistant
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <AppNav />
            <LogoutButton />
          </div>
        </div>
      </header>
      {children}
    </div>
  );
}

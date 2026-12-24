import Link from "next/link";
import type { ReactNode } from "react";

import { AppNav, MovementsNav, PasswordLink } from "@/components/app-nav";
import { LanguageSelector } from "@/components/language-selector";
import { Mark } from "@/components/line-art";
import { LogoutButton } from "@/components/logout-button";
import { ThemeSelector } from "@/components/theme-selector";
import { getMessages } from "@/lib/i18n/server";

export default async function AppLayout({
  children,
}: {
  children: ReactNode;
}) {
  const t = await getMessages();

  return (
    // A page marked `data-fill` (the chat) takes the window height and scrolls
    // inside; on very short screens the whole page scrolls as usual.
    <div className="mx-auto w-full max-w-6xl lg:grid lg:grid-cols-[11rem_minmax(0,1fr)] lg:gap-10 [@media(min-height:36rem)]:has-[[data-fill]]:h-dvh max-lg:has-[[data-fill]]:flex max-lg:has-[[data-fill]]:flex-col lg:has-[[data-fill]]:grid-rows-[minmax(0,1fr)]">
      <a
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:bg-ink focus:text-canvas focus:px-4 focus:py-2"
        href="#main-content"
      >
        {t.shell.skipToContent}
      </a>
      <header className="grid grid-cols-[1fr_auto] items-center gap-x-2 border-b border-line px-4 pt-3 sm:px-6 lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col lg:items-stretch lg:gap-8 lg:overflow-y-auto lg:border-b-0 lg:pt-12 lg:pr-0 lg:pb-8">
        <Link
          className="flex items-center gap-2 font-medium tracking-tight"
          href="/"
        >
          <Mark />
          <span className="max-[519px]:sr-only">MoneyAssistant</span>
        </Link>
        <div className="col-span-2 row-start-2 pt-1 lg:pt-0">
          <AppNav />
        </div>
        <div className="flex items-center gap-1 max-lg:flex-wrap max-lg:justify-end lg:mt-auto lg:-ml-3 lg:flex-col lg:items-start lg:gap-3">
          <ThemeSelector />
          <LanguageSelector />
          <PasswordLink />
          <LogoutButton />
        </div>
      </header>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <MovementsNav />
        {children}
      </div>
    </div>
  );
}

"use client";

import { createContext, useContext, type ReactNode } from "react";

import { messages, type Locale, type Messages } from ".";

const LocaleContext = createContext<Locale>("es");

export function LocaleProvider({
  children,
  locale,
}: {
  children: ReactNode;
  locale: Locale;
}) {
  return <LocaleContext value={locale}>{children}</LocaleContext>;
}

export function useLocale(): Locale {
  return useContext(LocaleContext);
}

export function useMessages(): Messages {
  return messages[useLocale()];
}

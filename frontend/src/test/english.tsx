// Testing Library for suites that assert the English copy. Without this module
// everything renders in Spanish, the default.
import { render as baseRender } from "@testing-library/react";
import type { ReactElement, ReactNode } from "react";

import { LOCALE_COOKIE } from "@/lib/i18n";
import { LocaleProvider } from "@/lib/i18n/client";

export * from "@testing-library/react";

document.cookie = `${LOCALE_COOKIE}=en`;

function English({ children }: { children: ReactNode }) {
  return <LocaleProvider locale="en">{children}</LocaleProvider>;
}

export function render(ui: ReactElement) {
  return baseRender(ui, { wrapper: English });
}

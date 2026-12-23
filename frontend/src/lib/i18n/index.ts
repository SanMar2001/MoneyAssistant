import { en } from "./en";
import { es, type Messages } from "./es";

// Display preference only, like ma_theme; a missing cookie means Spanish.
export const LOCALE_COOKIE = "ma_locale";

export type Locale = "es" | "en";
export type { Messages };

export const messages: Record<Locale, Messages> = { es, en };

export function toLocale(value: string | undefined): Locale {
  return value === "en" ? "en" : "es";
}

// Error codes, not translated texts, are kept in state so that switching the
// language also translates the errors already on screen.
export function errorText(errors: { fallback: string }, code: string): string {
  return (errors as Record<string, string>)[code] ?? errors.fallback;
}

import type { Locale } from "@/lib/i18n";

const TAGS: Record<Locale, string> = { es: "es-CO", en: "en-US" };

// UTC on both sides: backend dates have no time and must never shift a day.
function format(
  isoDate: string,
  locale: Locale,
  options: Intl.DateTimeFormatOptions,
): string {
  return new Intl.DateTimeFormat(TAGS[locale], {
    ...options,
    timeZone: "UTC",
  }).format(new Date(`${isoDate}T00:00:00Z`));
}

/** `YYYY-MM-DD` as "10 de diciembre de 2026" or "December 10, 2026". */
export function formatDate(date: string, locale: Locale): string {
  return format(date, locale, { day: "numeric", month: "long", year: "numeric" });
}

/** `YYYY-MM` as "diciembre de 2026" or "December 2026". */
export function formatMonth(month: string, locale: Locale): string {
  return format(`${month}-01`, locale, { month: "long", year: "numeric" });
}

/** Same as formatMonth, for a label that starts a line. */
export function formatMonthTitle(month: string, locale: Locale): string {
  const label = formatMonth(month, locale);
  return label.charAt(0).toUpperCase() + label.slice(1);
}

/** An instant as local clock time, for example "10:42 a. m.". */
export function formatTime(instant: string, locale: Locale): string {
  return new Intl.DateTimeFormat(TAGS[locale], {
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(instant));
}

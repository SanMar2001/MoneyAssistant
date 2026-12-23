"use client";

import { useRouter } from "next/navigation";

import { LOCALE_COOKIE, type Locale } from "@/lib/i18n";
import { useLocale, useMessages } from "@/lib/i18n/client";

// Each language is named in itself, so it can be found from the other one.
const options: { value: Locale; label: string }[] = [
  { value: "es", label: "Español" },
  { value: "en", label: "English" },
];

function rememberLocale(locale: Locale) {
  document.cookie = `${LOCALE_COOKIE}=${locale}; path=/; samesite=lax; max-age=31536000`;
}

export function LanguageSelector() {
  const router = useRouter();
  const locale = useLocale();
  const t = useMessages();

  return (
    <fieldset className="flex">
      <legend className="sr-only">{t.shell.language}</legend>
      {options.map(({ label, value }) => (
        <label
          className="grid size-8 lg:size-9 cursor-pointer place-items-center rounded-full border border-transparent text-xs font-medium text-muted transition-colors hover:text-ink has-checked:border-ink has-checked:text-ink has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink"
          key={value}
          title={label}
        >
          <input
            aria-label={label}
            checked={locale === value}
            className="sr-only"
            lang={value}
            name="language"
            onChange={() => {
              rememberLocale(value);
              // The server re-renders every text; form drafts are kept.
              router.refresh();
            }}
            type="radio"
          />
          <span aria-hidden="true">{value.toUpperCase()}</span>
        </label>
      ))}
    </fieldset>
  );
}

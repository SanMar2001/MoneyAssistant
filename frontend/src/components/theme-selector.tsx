"use client";

import { useSyncExternalStore } from "react";

import { useMessages } from "@/lib/i18n/client";
import { THEME_COOKIE, type Theme } from "@/lib/theme";

const options: { value: Theme; icon: string }[] = [
  { value: "system", icon: "M4 5h16v11H4zM9 20h6M12 16v4" },
  {
    value: "light",
    icon: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.4 1.4M17.6 17.6 19 19M5 19l1.4-1.4M17.6 6.4 19 5",
  },
  { value: "dark", icon: "M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5Z" },
];

// <html data-theme> is the single source of truth; the server sets it from the
// cookie and this control updates both.
function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, {
    attributeFilter: ["data-theme"],
  });
  return () => observer.disconnect();
}

function currentTheme(): Theme {
  return (document.documentElement.dataset.theme as Theme) ?? "system";
}

function selectTheme(theme: Theme) {
  document.cookie = `${THEME_COOKIE}=${theme}; path=/; samesite=lax; max-age=${
    theme === "system" ? 0 : 31536000
  }`;
  const apply = () => {
    if (theme === "system") {
      delete document.documentElement.dataset.theme;
    } else {
      document.documentElement.dataset.theme = theme;
    }
  };
  if ("startViewTransition" in document) {
    document.startViewTransition(apply);
  } else {
    apply();
  }
}

export function ThemeSelector() {
  const t = useMessages().shell;
  const theme = useSyncExternalStore<Theme>(
    subscribe,
    currentTheme,
    () => "system",
  );

  return (
    <fieldset className="flex">
      <legend className="sr-only">{t.theme}</legend>
      {options.map(({ icon, value }) => (
        <label
          className="grid size-8 lg:size-9 cursor-pointer place-items-center rounded-full border border-transparent text-muted transition-colors hover:text-ink has-checked:border-ink has-checked:text-ink has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink"
          key={value}
          title={t.themes[value]}
        >
          <input
            aria-label={t.themes[value]}
            checked={theme === value}
            className="sr-only"
            name="theme"
            onChange={() => selectTheme(value)}
            type="radio"
          />
          <svg
            aria-hidden="true"
            className="size-4"
            fill="none"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="1.5"
            viewBox="0 0 24 24"
          >
            <path d={icon} />
          </svg>
        </label>
      ))}
    </fieldset>
  );
}

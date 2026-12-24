"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { useMessages } from "@/lib/i18n/client";

const links = [
  { href: "/", key: "home" },
  { href: "/movements", key: "movements" },
  { href: "/budgets", key: "budgets" },
  { href: "/accounts", key: "accounts" },
  { href: "/assistant", key: "assistant" },
] as const;

const movementsLinks = [
  { href: "/movements", key: "movements" },
  { href: "/recurring-movements", key: "recurring" },
  { href: "/categories", key: "categories" },
] as const;

function inMovements(pathname: string) {
  return movementsLinks.some(({ href }) => href === pathname);
}

export function AppNav() {
  const pathname = usePathname();
  const t = useMessages().shell;

  return (
    <nav aria-label={t.mainNav}>
      <ul className="flex flex-wrap gap-x-5 lg:flex-col">
        {links.map(({ href, key }) => {
          // MovementsNav marks the page itself; here it is only the active section.
          const section = href === "/movements" && inMovements(pathname);
          const active = section || pathname === href;
          return (
            <li key={href}>
              <Link
                aria-current={section ? "true" : active ? "page" : undefined}
                className={`flex min-h-11 items-center border-b text-sm transition-colors hover:text-ink lg:min-h-8 lg:border-b-0 lg:after:ml-auto lg:after:size-1 lg:after:rounded-full ${
                  active
                    ? "border-ink font-medium text-ink lg:after:bg-ink"
                    : "border-transparent text-muted"
                }`}
                href={href}
              >
                {t.nav[key]}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

// Next to "Sign out", not a main destination (ADR-0013).
export function PasswordLink() {
  const current = usePathname() === "/password";
  const t = useMessages().password;

  return (
    <Link
      aria-current={current ? "page" : undefined}
      className={`flex min-h-11 items-center rounded-full px-3 text-sm font-medium transition-colors hover:bg-panel-strong hover:text-ink ${
        current ? "text-ink" : "text-muted"
      }`}
      href="/password"
    >
      {t.title}
    </Link>
  );
}

export function MovementsNav() {
  const pathname = usePathname();
  const t = useMessages().shell;

  if (!inMovements(pathname)) {
    return null;
  }

  return (
    <nav
      aria-label={t.movementsNav}
      className="mx-auto w-full max-w-4xl px-4 pt-4 sm:px-6 lg:-mb-6 lg:pt-10"
    >
      <ul className="-ml-3 flex flex-wrap gap-1">
        {movementsLinks.map(({ href, key }) => {
          const current = pathname === href;
          return (
            <li key={href}>
              <Link
                aria-current={current ? "page" : undefined}
                className={`flex min-h-11 items-center rounded-full px-3 text-sm transition-colors hover:text-ink lg:min-h-9 ${
                  current ? "bg-panel-strong font-medium text-ink" : "text-muted"
                }`}
                href={href}
              >
                {t.nav[key]}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

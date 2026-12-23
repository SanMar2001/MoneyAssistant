"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { useMessages } from "@/lib/i18n/client";

// Only routes that exist today.
const links = [
  { href: "/", key: "home" },
  { href: "/accounts", key: "accounts" },
  { href: "/categories", key: "categories" },
  { href: "/movements", key: "movements" },
  { href: "/budgets", key: "budgets" },
  { href: "/recurring-movements", key: "recurring" },
] as const;

export function AppNav() {
  const pathname = usePathname();
  const t = useMessages().shell;

  return (
    <nav aria-label={t.mainNav}>
      <ul className="flex flex-wrap gap-x-5 lg:flex-col">
        {links.map(({ href, key }) => {
          const current = pathname === href;
          return (
            <li key={href}>
              <Link
                aria-current={current ? "page" : undefined}
                className={`flex min-h-11 items-center border-b text-sm transition-colors hover:text-ink lg:min-h-8 lg:border-b-0 lg:after:ml-auto lg:after:size-1 lg:after:rounded-full ${
                  current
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

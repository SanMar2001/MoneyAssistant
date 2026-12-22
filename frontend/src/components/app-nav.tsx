"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

// Only routes that exist today.
const links = [
  { href: "/", label: "Profile" },
  { href: "/accounts", label: "Accounts" },
  { href: "/categories", label: "Categories" },
  { href: "/movements", label: "Movements" },
  { href: "/budgets", label: "Budgets" },
  { href: "/recurring-movements", label: "Recurring" },
] as const;

export function AppNav() {
  const pathname = usePathname();

  return (
    <nav aria-label="Main">
      <ul className="flex items-center gap-1">
        {links.map(({ href, label }) => {
          const current = pathname === href;
          return (
            <li key={href}>
              <Link
                aria-current={current ? "page" : undefined}
                className={`inline-flex rounded px-3 py-2 text-sm font-medium hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-900 dark:hover:bg-zinc-800 dark:focus-visible:outline-zinc-100${
                  current ? " underline decoration-2 underline-offset-4" : ""
                }`}
                href={href}
              >
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

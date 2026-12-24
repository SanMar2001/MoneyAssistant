import { cleanup, render, screen, within } from "@/test/english";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AppNav, MovementsNav, PasswordLink } from "./app-nav";

const navigation = vi.hoisted(() => ({ pathname: "/" }));

vi.mock("next/navigation", () => ({
  usePathname: () => navigation.pathname,
}));

afterEach(cleanup);

function renderAt(pathname: string) {
  navigation.pathname = pathname;
  return render(
    <>
      <AppNav />
      <MovementsNav />
      <PasswordLink />
    </>,
  ).container;
}

const linksIn = (nav: HTMLElement) =>
  within(nav)
    .getAllByRole("link")
    .map((link) => [link.textContent, link.getAttribute("href")]);

describe("AppNav and MovementsNav", () => {
  it("lists the main destinations by frequency of use", () => {
    renderAt("/");
    expect(linksIn(screen.getByRole("navigation", { name: "Main" }))).toEqual([
      ["Home", "/"],
      ["Movements", "/movements"],
      ["Budgets", "/budgets"],
      ["Accounts", "/accounts"],
      ["Assistant", "/assistant"],
    ]);
  });

  it.each([
    ["/", "Home"],
    ["/budgets", "Budgets"],
    ["/accounts", "Accounts"],
    ["/assistant", "Assistant"],
    ["/password", "Password"],
  ])("marks only the current page at %s, without the sub-navigation", (path, name) => {
    const container = renderAt(path);
    expect(container.querySelectorAll("[aria-current]")).toHaveLength(1);
    expect(screen.getByRole("link", { name })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(
      screen.queryByRole("navigation", { name: "Movements sections" }),
    ).not.toBeInTheDocument();
  });

  it.each([
    ["/movements", "Movements"],
    ["/recurring-movements", "Recurring"],
    ["/categories", "Categories"],
  ])("marks one page and the active section at %s", (path, name) => {
    const container = renderAt(path);
    const main = screen.getByRole("navigation", { name: "Main" });
    const sub = screen.getByRole("navigation", { name: "Movements sections" });

    expect(linksIn(sub)).toEqual([
      ["Movements", "/movements"],
      ["Recurring", "/recurring-movements"],
      ["Categories", "/categories"],
    ]);
    expect(container.querySelectorAll('[aria-current="page"]')).toHaveLength(1);
    expect(within(sub).getByRole("link", { name })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(within(main).getByRole("link", { name: "Movements" })).toHaveAttribute(
      "aria-current",
      "true",
    );
  });

  it("marks nothing on an unknown route", () => {
    expect(
      renderAt("/login").querySelectorAll("[aria-current]"),
    ).toHaveLength(0);
  });
});

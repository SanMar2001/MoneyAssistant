import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AppNav } from "./app-nav";

const navigation = vi.hoisted(() => ({ pathname: "/" }));

vi.mock("next/navigation", () => ({
  usePathname: () => navigation.pathname,
}));

afterEach(cleanup);

describe("AppNav", () => {
  it("marks the current route with aria-current", () => {
    navigation.pathname = "/";
    render(<AppNav />);

    const nav = screen.getByRole("navigation", { name: "Main" });
    expect(nav).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Profile" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  it("does not mark other routes as current", () => {
    navigation.pathname = "/login";
    render(<AppNav />);

    expect(screen.getByRole("link", { name: "Profile" })).not.toHaveAttribute(
      "aria-current",
    );
    expect(
      screen.getByRole("link", { name: "Accounts" }),
    ).not.toHaveAttribute("aria-current");
    expect(
      screen.getByRole("link", { name: "Categories" }),
    ).not.toHaveAttribute("aria-current");
    expect(
      screen.getByRole("link", { name: "Movements" }),
    ).not.toHaveAttribute("aria-current");
    expect(
      screen.getByRole("link", { name: "Budgets" }),
    ).not.toHaveAttribute("aria-current");
    expect(
      screen.getByRole("link", { name: "Recurring" }),
    ).not.toHaveAttribute("aria-current");
  });

  it("links to accounts and marks the route with aria-current", () => {
    navigation.pathname = "/accounts";
    render(<AppNav />);

    expect(screen.getByRole("link", { name: "Accounts" })).toHaveAttribute(
      "href",
      "/accounts",
    );
    expect(screen.getByRole("link", { name: "Accounts" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.getByRole("link", { name: "Profile" })).not.toHaveAttribute(
      "aria-current",
    );
  });

  it("marks the categories route with aria-current", () => {
    navigation.pathname = "/categories";
    render(<AppNav />);

    expect(screen.getByRole("link", { name: "Categories" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.getByRole("link", { name: "Profile" })).not.toHaveAttribute(
      "aria-current",
    );
  });

  it("marks the movements route with aria-current", () => {
    navigation.pathname = "/movements";
    render(<AppNav />);

    expect(screen.getByRole("link", { name: "Movements" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.getByRole("link", { name: "Categories" })).not.toHaveAttribute(
      "aria-current",
    );
  });

  it("links to budgets and recurring movements and marks the current route", () => {
    navigation.pathname = "/budgets";
    render(<AppNav />);

    expect(screen.getByRole("link", { name: "Budgets" })).toHaveAttribute(
      "href",
      "/budgets",
    );
    expect(screen.getByRole("link", { name: "Budgets" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.getByRole("link", { name: "Recurring" })).toHaveAttribute(
      "href",
      "/recurring-movements",
    );
    expect(screen.getByRole("link", { name: "Recurring" })).not.toHaveAttribute(
      "aria-current",
    );
    cleanup();

    navigation.pathname = "/recurring-movements";
    render(<AppNav />);
    expect(screen.getByRole("link", { name: "Recurring" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.getByRole("link", { name: "Budgets" })).not.toHaveAttribute(
      "aria-current",
    );
  });
});

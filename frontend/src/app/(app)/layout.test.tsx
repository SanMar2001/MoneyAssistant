import { cleanup, render, screen } from "@/test/english";
import { afterEach, describe, expect, it, vi } from "vitest";

import AppLayout from "./layout";

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ replace: vi.fn() }),
}));

afterEach(cleanup);

describe("AppLayout", () => {
  it("provides a banner, navigation, skip link and main content target", async () => {
    render(
      await AppLayout({
        children: <main id="main-content">Page body</main>,
      }),
    );

    expect(screen.getByRole("banner")).toBeInTheDocument();
    expect(
      screen.getByRole("navigation", { name: "Main" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Skip to content" }),
    ).toHaveAttribute("href", "#main-content");
    expect(
      screen.getByRole("link", { name: "MoneyAssistant" }),
    ).toHaveAttribute("href", "/");
    expect(screen.getByRole("link", { name: "Password" })).toHaveAttribute(
      "href",
      "/password",
    );
    expect(
      screen.getByRole("button", { name: "Sign out" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("main")).toHaveTextContent("Page body");
  });
});

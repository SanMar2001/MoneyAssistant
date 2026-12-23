import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ThemeSelector } from "./theme-selector";

const root = document.documentElement;

afterEach(() => {
  cleanup();
  delete root.dataset.theme;
  document.cookie = "ma_theme=; path=/; max-age=0";
  Reflect.deleteProperty(document, "startViewTransition");
});

describe("ThemeSelector", () => {
  it("reflects the theme the server rendered", () => {
    root.dataset.theme = "dark";
    render(<ThemeSelector />);

    expect(screen.getByRole("group", { name: "Tema" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Oscuro" })).toBeChecked();
  });

  it("applies and remembers a choice, and forgets it for the system theme", async () => {
    render(<ThemeSelector />);
    expect(screen.getByRole("radio", { name: "Sistema" })).toBeChecked();

    fireEvent.click(screen.getByRole("radio", { name: "Oscuro" }));
    expect(root.dataset.theme).toBe("dark");
    expect(document.cookie).toContain("ma_theme=dark");
    await waitFor(() =>
      expect(screen.getByRole("radio", { name: "Oscuro" })).toBeChecked(),
    );

    fireEvent.click(screen.getByRole("radio", { name: "Sistema" }));
    expect(root.dataset.theme).toBeUndefined();
    expect(document.cookie).not.toContain("ma_theme");
    await waitFor(() =>
      expect(screen.getByRole("radio", { name: "Sistema" })).toBeChecked(),
    );
  });

  it("changes the theme inside a view transition when available", () => {
    const start = vi.fn((update: () => void) => update());
    Object.assign(document, { startViewTransition: start });
    render(<ThemeSelector />);

    fireEvent.click(screen.getByRole("radio", { name: "Claro" }));
    expect(start).toHaveBeenCalledOnce();
    expect(root.dataset.theme).toBe("light");
  });
});

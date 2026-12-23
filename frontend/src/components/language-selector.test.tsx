import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { CategoriesManager } from "@/app/(app)/categories/categories-manager";
import { getLocale } from "@/lib/i18n/server";
import { LocaleProvider } from "@/lib/i18n/client";

import { LanguageSelector } from "./language-selector";

const router = vi.hoisted(() => ({ refresh: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

afterEach(() => {
  cleanup();
  document.cookie = "ma_locale=; path=/; max-age=0";
});

it("remembers the chosen language where the server reads it and refreshes", async () => {
  render(<LanguageSelector />);
  expect(screen.getByRole("group", { name: "Idioma" })).toBeInTheDocument();
  expect(screen.getByRole("radio", { name: "Español" })).toBeChecked();
  await expect(getLocale()).resolves.toBe("es");

  fireEvent.click(screen.getByRole("radio", { name: "English" }));
  await expect(getLocale()).resolves.toBe("en");
  expect(router.refresh).toHaveBeenCalledOnce();
});

it("translates errors already on screen and keeps the draft", () => {
  const screenIn = (locale: "es" | "en") => (
    <LocaleProvider locale={locale}>
      <CategoriesManager categories={[]} />
    </LocaleProvider>
  );
  const { rerender } = render(screenIn("es"));
  fireEvent.change(screen.getByLabelText("Nombre de la categoría"), {
    target: { value: "  " },
  });
  fireEvent.click(screen.getByRole("button", { name: "Crear categoría" }));
  expect(screen.getByRole("alert")).toHaveTextContent(
    "Escribe un nombre para la categoría.",
  );

  rerender(screenIn("en"));
  expect(screen.getByRole("alert")).toHaveTextContent("Enter a category name.");
  expect(screen.getByLabelText("Category name")).toHaveValue("  ");
});

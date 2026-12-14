import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { Page } from "./page";

afterEach(cleanup);

describe("Page", () => {
  it("renders one h1 inside the main landmark", () => {
    render(
      <Page description="Signed in as e2e@example.com." title="MoneyAssistant">
        <p>Content</p>
      </Page>,
    );

    expect(screen.getByRole("main")).toHaveAttribute("id", "main-content");
    expect(
      screen.getByRole("heading", { level: 1, name: "MoneyAssistant" }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(
      screen.getByText("Signed in as e2e@example.com."),
    ).toBeInTheDocument();
  });
});

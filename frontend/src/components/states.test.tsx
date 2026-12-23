import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { EmptyState, ErrorState, LoadingState } from "./states";

afterEach(cleanup);

describe("states", () => {
  it("announces loading progress", () => {
    render(<LoadingState title="Loading…" />);

    const status = screen.getByRole("status");
    expect(status).toHaveAttribute("aria-busy", "true");
    expect(status).toHaveTextContent("Loading…");
  });

  it("renders empty copy without stealing focus or alerts", () => {
    render(
      <EmptyState
        description="Create a category to get started."
        title="No categories yet"
      />,
    );

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByText("No categories yet")).toBeInTheDocument();
    expect(
      screen.getByText("Create a category to get started."),
    ).toBeInTheDocument();
  });

  it("exposes errors as alerts", () => {
    render(<ErrorState description="Try again later." title="Could not load" />);

    expect(screen.getByRole("alert")).toHaveTextContent("Could not load");
    expect(screen.getByRole("alert")).toHaveTextContent("Try again later.");
  });
});

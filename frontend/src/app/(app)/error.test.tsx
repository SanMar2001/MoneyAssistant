import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import AppError from "./error";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("AppError boundary", () => {
  it("renders a consistent error state, logs the error and retries", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const reset = vi.fn();
    const error = new Error("boom");

    render(<AppError error={error} reset={reset} />);

    expect(screen.getByRole("alert")).toHaveTextContent("Could not load this page");
    expect(log).toHaveBeenCalledWith(error);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(reset).toHaveBeenCalledTimes(1);
  });
});

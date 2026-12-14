import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { TextField } from "./text-field";

afterEach(cleanup);

describe("TextField", () => {
  it("associates the label, hint and error with the input", () => {
    render(
      <TextField
        error="Enter a valid email address."
        hint="Use your work email."
        id="email"
        label="Email"
        name="email"
      />,
    );

    const input = screen.getByLabelText("Email");
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAccessibleDescription(
      "Use your work email. Enter a valid email address.",
    );
  });

  it("omits aria attributes when there is no hint or error", () => {
    render(<TextField id="password" label="Password" type="password" />);

    const input = screen.getByLabelText("Password");
    expect(input).not.toHaveAttribute("aria-invalid");
    expect(input).not.toHaveAttribute("aria-describedby");
  });
});

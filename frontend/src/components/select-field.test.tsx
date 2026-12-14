import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { SelectField } from "./select-field";

afterEach(cleanup);

describe("SelectField", () => {
  it("associates the label with the select", () => {
    render(
      <SelectField id="type" label="Type">
        <option value="income">Income</option>
        <option value="expense">Expense</option>
      </SelectField>,
    );

    expect(screen.getByRole("combobox", { name: "Type" })).toHaveValue(
      "income",
    );
  });

  it("wires the hint and error to the select", () => {
    render(
      <SelectField
        error="Choose a category."
        hint="One of your categories."
        id="category"
        label="Category"
      >
        <option value="">Select…</option>
      </SelectField>,
    );

    const select = screen.getByRole("combobox", { name: "Category" });
    expect(select).toHaveAttribute("aria-invalid", "true");
    expect(select).toHaveAttribute(
      "aria-describedby",
      "category-hint category-error",
    );
    expect(screen.getByRole("alert")).toHaveTextContent("Choose a category.");
  });
});

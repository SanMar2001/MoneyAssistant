import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";

import { BudgetProgress } from "./budget-progress";

afterEach(cleanup);

it.each([
  ["500.00", "234.56", "46", "46 % usado"],
  ["100.00", "100.00", "100", "100 % usado"],
  ["100.00", "100.01", "100", "100 % usado · Excedido"],
  ["999999999999.99", "0.00", "0", "0 % usado"],
])("limit %s with %s spent", (amount, spent, now, text) => {
  render(<BudgetProgress amount={amount} spent={spent} />);

  const meter = screen.getByRole("meter", { name: "Avance del presupuesto" });
  expect(meter).toHaveAttribute("aria-valuenow", now);
  expect(meter).toHaveAttribute("aria-valuetext", text);
  expect(screen.getByText(text)).toBeInTheDocument();
});

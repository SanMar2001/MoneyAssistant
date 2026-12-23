import { expect, it } from "vitest";

import { formatDate, formatMonth, formatMonthTitle } from "./dates";

it("formats backend dates in each language without shifting the day", () => {
  expect(formatDate("2026-12-01", "es")).toBe("1 de diciembre de 2026");
  expect(formatDate("2026-12-01", "en")).toBe("December 1, 2026");
  expect(formatMonth("2026-12", "es")).toBe("diciembre de 2026");
  expect(formatMonthTitle("2026-12", "es")).toBe("Diciembre de 2026");
  expect(formatMonth("2026-12", "en")).toBe("December 2026");
});

import { describe, expect, it } from "vitest";

import { formatAmount, formatCop } from "./format";

describe("Colombian amount formatting", () => {
  it("groups thousands with dots and uses a comma for decimals", () => {
    expect(formatAmount("1555455.00")).toBe("1.555.455,00");
    expect(formatAmount("480000.00")).toBe("480.000,00");
    expect(formatAmount("12.5")).toBe("12,50");
    expect(formatAmount("0")).toBe("0,00");
  });

  it("keeps negative amounts and large values exact", () => {
    expect(formatAmount("-25.56")).toBe("−25,56");
    expect(formatAmount("1234567890123.45")).toBe("1.234.567.890.123,45");
  });

  it("formats COP labels with the sign before the currency", () => {
    expect(formatCop("1555455.00")).toBe("COP 1.555.455,00");
    expect(formatCop("-25.56")).toBe("−COP 25,56");
  });
});

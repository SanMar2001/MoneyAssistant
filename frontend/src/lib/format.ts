// Colombian COP display: dot thousands, comma decimals, always two decimals.
// API/input values stay exact dot-decimal strings; callers format only for display.
export function formatAmount(value: string): string {
  const trimmed = value.trim();
  const negative = trimmed.startsWith("-");
  const unsigned = negative ? trimmed.slice(1) : trimmed;
  const [rawWhole = "0", rawFraction = ""] = unsigned.split(".");
  const whole = (rawWhole || "0").replace(/^0+(?=\d)/, "");
  const groupedWhole = new Intl.NumberFormat("es-CO", {
    maximumFractionDigits: 0,
  }).format(BigInt(whole));
  const fraction = rawFraction.padEnd(2, "0").slice(0, 2);
  return `${negative ? "−" : ""}${groupedWhole},${fraction}`;
}

export function formatCop(value: string): string {
  const formatted = formatAmount(value);
  return formatted.startsWith("−")
    ? `−COP ${formatted.slice(1)}`
    : `COP ${formatted}`;
}

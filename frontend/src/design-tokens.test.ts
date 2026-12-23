import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

// ADR-0012: colors live only in globals.css. Components use its tokens.
const offToken = [
  /\bdark:(?=\S)/, // the class variant, not a `dark:` object key
  /\b(?:bg|text|border|outline|ring|fill|stroke|decoration|shadow|divide|accent|caret|placeholder|from|via|to)-(?:white|black|(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3})\b/,
  /["'[(:]\s*#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})\b/i,
  /\b(?:rgba?|hsla?|oklch|oklab)\(/,
];

const usesOffTokenColor = (line: string) =>
  offToken.some((pattern) => pattern.test(line));

describe("design tokens", () => {
  it("recognizes colors that bypass the tokens", () => {
    for (const line of [
      'className="dark:bg-panel"',
      'className="text-red-600"',
      'className="bg-white"',
      'style={{ color: "#fff" }}',
      'className="bg-[#101010]"',
      'fill="rgb(0 0 0)"',
    ]) {
      expect(usesOffTokenColor(line), line).toBe(true);
    }
    for (const line of [
      'className="bg-panel text-muted border-line-strong"',
      'href="#main-content"',
      'themes: { light: "Light", dark: "Dark" },',
    ]) {
      expect(usesOffTokenColor(line), line).toBe(false);
    }
  });

  it("finds no such color in the source", () => {
    const src = join(process.cwd(), "src");
    const offenders = readdirSync(src, { recursive: true, encoding: "utf8" })
      .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file))
      .flatMap((file) =>
        readFileSync(join(src, file), "utf8")
          .split("\n")
          .flatMap((line, index) =>
            usesOffTokenColor(line) ? [`${file}:${index + 1} ${line.trim()}`] : [],
          ),
      );
    expect(offenders).toEqual([]);
  });
});

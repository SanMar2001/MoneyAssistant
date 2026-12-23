import { expect, it } from "vitest";

import { errorText, messages, toLocale } from ".";

// Every text by its path; functions are called so their copy is compared too.
function texts(value: unknown, path = ""): [string, string][] {
  if (typeof value === "function") {
    return [0, 1, 2, null].flatMap((sample, index) =>
      texts(value(sample, "·", "·", "·"), `${path}(${index})`),
    );
  }
  if (typeof value === "object" && value !== null) {
    return Object.entries(value).flatMap(([key, child]) =>
      texts(child, `${path}.${key}`),
    );
  }
  return [[path, String(value)]];
}

// Same in both languages on purpose.
const SHARED = [/movementLabel/];

it("defines the same non-empty texts in both languages, all translated", () => {
  const es = texts(messages.es);
  const en = new Map(texts(messages.en));

  expect(es.map(([path]) => path)).toEqual([...en.keys()]);
  for (const [path, text] of es) {
    expect(text.trim(), path).not.toBe("");
    expect(en.get(path)?.trim(), path).not.toBe("");
    if (!SHARED.some((pattern) => pattern.test(path))) {
      expect(text, path).not.toBe(en.get(path));
    }
  }
});

it("falls back to Spanish for a missing or unknown cookie", () => {
  expect(toLocale(undefined)).toBe("es");
  expect(toLocale("fr")).toBe("es");
  expect(toLocale("en")).toBe("en");
});

it("uses the screen fallback for an unknown error code", () => {
  const { errors } = messages.es.categories;
  expect(errorText(errors, "duplicate_name")).toBe(errors.duplicate_name);
  expect(errorText(errors, "category_request_failed")).toBe(errors.fallback);
});

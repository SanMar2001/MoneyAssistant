import "@testing-library/jest-dom/vitest";
import { vi } from "vitest";

// Server code reads the same cookies the test document holds.
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => {
      const pair = document.cookie
        .split("; ")
        .find((entry) => entry.startsWith(`${name}=`));
      return pair ? { name, value: pair.slice(name.length + 1) } : undefined;
    },
  }),
}));
